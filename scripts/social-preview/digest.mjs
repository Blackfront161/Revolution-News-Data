import { createHash } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { franc } from 'franc-min';
import { deliver, gitHubLedger } from './delivery.mjs';
import { checkPublicTarget, HOME, originalKey, readFeed, renderPost } from './preview.mjs';
import { mastodonPublisher } from './publish.mjs';

const REPOSITORY = 'Blackfront161/Revolution-News-Data';
const HOUR = 3600000;
const SINGAPORE_OFFSET = 8 * HOUR;
const PLATFORMS = ['mastodon', 'bluesky'];
const SOURCES = new Map([
  ['APTN News', ['aptnnews.ca', 'www.aptnnews.ca']],
  ['African Arguments', ['africanarguments.org']],
  ['African Feminism', ['africanfeminism.com']],
  ['ANF English (Kurdistan)', ['english.anf-news.com']],
  ['Autostraddle News', ['www.autostraddle.com']],
  ['Democracy Now! (Global)', ['www.democracynow.org']],
  ['Electronic Frontier Foundation', ['www.eff.org', 'eff.org']],
  ['Feminist Newswire', ['feminist.org']],
  ['Groundxero', ['www.groundxero.in', 'groundxero.in']],
  ['IndigiNews', ['indiginews.com']],
  ['Kodao Productions', ['kodao.org']],
  ['Labor Notes', ['labornotes.org', 'www.labornotes.org']],
  ['Libcom (Workplace)', ['libcom.org']],
  ['New Bloom (TW)', ['newbloommag.net']],
  ['Nunatsiaq News', ['nunatsiaq.com']],
  ['Prachatai English', ['prachataienglish.com']],
  ['ROAPE', ['roape.net']],
  ['The Elephant (Kenya)', ['www.theelephant.info']],
  ['Truthout', ['truthout.org']],
  ['Unicorn Riot', ['unicornriot.ninja']],
  ['World BEYOND War', ['worldbeyondwar.org']],
  ['WoMin African Alliance', ['womin.africa']],
  ['ZNet (International)', ['znetwork.org']],
]);

function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

export function configuredPlatforms(value = '') {
  const requested = value.split(',').map((platform) => platform.trim());
  if (requested.length > 2 || new Set(requested).size !== requested.length
      || !requested.every((platform) => PLATFORMS.includes(platform))) {
    throw new Error('Set WRN_SOCIAL_DIGEST_PLATFORMS to mastodon, bluesky or mastodon,bluesky.');
  }
  return PLATFORMS.filter((platform) => requested.includes(platform));
}

export function scheduledSlot(startedAt, now = Date.now()) {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started) || now < started) throw new Error('Invalid digest run start time.');
  const slot = (at) => {
    const local = new Date(at + SINGAPORE_OFFSET);
    return `${local.toISOString().slice(0, 10)}/${1 + Math.floor(local.getUTCHours() / 6)}`;
  };
  if (slot(started) !== slot(now)) throw new Error('The original delivery slot expired. Wait for the next regular run.');
  return slot(now);
}

function headlineKey(title) {
  return title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function digestCandidates(feed, now = Date.now()) {
  if (!Array.isArray(feed)) throw new Error('Public feed must be an array.');
  const candidates = [];
  for (const row of feed) {
    if (!row || !['en', 'und'].includes(row.language) || row.editorialReview !== false
        || row.editorialReviewReasons?.length || row.rightsReview || row.spam || row.placeholder || row.revoked || row.deleted || row.withdrawn
        || [row.contentPolicy, row.rightsPolicy, row.contentStatus, row.contentMode, row.importMode, row.status]
          .some((value) => ['metadata-only', 'revoked', 'deleted', 'withdrawn'].includes(value))
        || typeof row.title !== 'string' || typeof row.pubDate !== 'string') continue;
    const age = now - Date.parse(row.pubDate);
    if (!Number.isFinite(age) || age < 0 || age > 48 * HOUR) continue;
    let original;
    let key;
    try {
      key = originalKey(row.link);
      original = new URL(row.link);
    } catch { continue; }
    if (!SOURCES.get(row.quelleName)?.includes(original.hostname) || original.port || original.pathname === '/') continue;
    const title = row.title.trim().replace(/ +/g, ' ');
    if (title.length < 24 || title.length > 230 || !/^[\p{Script=Latin}\p{M}\p{N}\p{P}\p{Zs}]+$/u.test(title)
        || /https?:|www\.|<|>|@|&(?:#\d+|\w+);|^(?:untitled|no title|advertisement|sponsored|login|error)\b/i.test(title)
        || franc(title, { minLength: 24 }) !== 'eng') continue;
    const published = new Date(row.pubDate).toISOString();
    try {
      const post = renderPost({
        id: hash(key), english: title, source: row.quelleName, original: original.href, published, target: { url: HOME },
      });
      candidates.push({ post, heading: headlineKey(title) });
    } catch { continue; }
  }
  candidates.sort((a, b) => b.post.published.localeCompare(a.post.published) || a.post.id.localeCompare(b.post.id));
  const seen = new Set();
  return candidates.filter(({ post, heading }) => {
    if (seen.has(post.id) || seen.has(heading)) return false;
    seen.add(post.id).add(heading);
    return true;
  }).map(({ post, heading }) => ({ ...post, headlineId: hash(heading) }));
}

async function checkOriginal(url, request = fetch) {
  try {
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    return response.ok && /\btext\/html\b/i.test(response.headers.get('content-type') ?? '');
  } catch { return false; }
}

async function existingDelivery(platform, slot, ledger) {
  const postId = await ledger.slotPost(platform, slot);
  return postId ? ledger.deliveryRecord(`${platform}/${postId}`) : null;
}

export async function isCoolingDown(platform, slot, ledger, now = Date.now()) {
  const [date, index] = slot.split('/');
  const prior = index === '1'
    ? `${new Date(Date.parse(`${date}T00:00:00Z`) - 24 * HOUR).toISOString().slice(0, 10)}/4`
    : `${date}/${Number(index) - 1}`;
  const delivery = await existingDelivery(platform, prior, ledger);
  return Boolean(delivery?.attemptedAt && now - Date.parse(delivery.attemptedAt) < 1.5 * HOUR);
}

export async function runSlot({ platform, slot, candidates, ledger, makePublisher, verify = checkOriginal }) {
  const owner = await ledger.slotPost(platform, slot);
  if (owner) {
    const record = await ledger.deliveryRecord(`${platform}/${owner}`);
    if (record) return { state: record.status === 'pending' ? 'pending-review' : 'already-reserved' };
  }
  let checks = 0;
  for (const post of candidates) {
    if ((owner && post.id !== owner) || await ledger.exists(`${platform}/${post.id}`)) continue;
    const headlineOwner = await ledger.headlinePost(platform, post.headlineId);
    if (headlineOwner && headlineOwner !== post.id) continue;
    if (++checks > 12) break;
    if (!await verify(post.original)) continue;
    const publisher = await makePublisher(post);
    if (!await ledger.claimHeadline(platform, post.headlineId, post.id)) continue;
    if (!await ledger.claimSlot(platform, slot, post.id)) return { state: 'already-reserved' };
    const [outcome] = await deliver([post], ledger, { [platform]: publisher });
    return { ...outcome, post };
  }
  return { state: owner ? 'reserved-post-unavailable' : 'no-eligible-post' };
}

async function reportDay(platform, slot, ledger) {
  if (!slot.endsWith('/4') || new Date(Date.now() + SINGAPORE_OFFSET).getUTCHours() !== 23) return;
  const date = slot.split('/')[0];
  let sent = 0;
  for (const index of [1, 2, 3, 4]) {
    const postId = await ledger.slotPost(platform, `${date}/${index}`);
    if (postId && (await ledger.deliveryRecord(`${platform}/${postId}`))?.status === 'sent') sent++;
  }
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n${date} Singapore · ${platform} · ${sent} confirmed digest posts.\n`);
  if (sent < 3) console.log(`::warning::${platform} ${date}: ${sent} confirmed posts, below the daily target of three to five.`);
}

async function liveSlot() {
  const { GITHUB_RUN_ID: run, WRN_LEDGER_TOKEN: token, GITHUB_EVENT_NAME: event } = process.env;
  if (!/^\d+$/.test(run ?? '') || !token) throw new Error('Missing scheduled run identity.');
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/actions/runs/${run}/attempts/1`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Cannot read scheduled run identity (HTTP ${response.status}).`);
  const data = await response.json();
  if (data.event !== event || data.head_branch !== 'main') throw new Error('Expected a digest run on main.');
  return scheduledSlot(data.run_started_at);
}

async function main() {
  const preview = process.argv.length === 3 && process.argv[2] === '--preview';
  const { WRN_PLATFORM: platform, WRN_DIGEST_PLATFORMS: platforms } = process.env;
  const allowedEvent = process.env.GITHUB_EVENT_NAME === 'schedule'
    || (process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' && process.env.WRN_DIGEST_MODE === 'publish');
  if (!preview && (process.argv.length !== 2 || process.env.GITHUB_ACTIONS !== 'true'
      || !allowedEvent || process.env.WRN_DIGEST_ENABLED !== 'true'
      || process.env.GITHUB_REPOSITORY !== REPOSITORY
      || process.env.GITHUB_WORKFLOW_REF !== `${REPOSITORY}/.github/workflows/social-digest.yml@refs/heads/main`
      || !configuredPlatforms(platforms).includes(platform))) {
    throw new Error('Live delivery requires the enabled digest workflow on main.');
  }
  const secret = platform === 'mastodon' ? process.env.WRN_MASTODON_TOKEN : process.env.WRN_BLUESKY_APP_PASSWORD;
  if (!preview && !secret?.trim()) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n- ${platform} · waiting for credentials\n`);
    console.log(`::warning::${platform}: waiting for credentials in wrn-social-digest.`);
    return;
  }
  const slot = preview ? undefined : await liveSlot();
  const ledger = preview ? undefined : gitHubLedger(process.env.WRN_LEDGER_TOKEN);
  if (!preview) {
    const existing = await existingDelivery(platform, slot, ledger);
    if (existing) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n- ${platform} · ${slot} · already reserved\n`);
      if (existing.status === 'pending') console.log(`::warning::${platform} ${slot}: delivery remains unresolved and blocked.`);
      await reportDay(platform, slot, ledger);
      return;
    }
    if (await isCoolingDown(platform, slot, ledger)) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n- ${platform} · ${slot} · waiting for the 90-minute interval\n`);
      await reportDay(platform, slot, ledger);
      return;
    }
  }
  const candidates = digestCandidates(await readFeed('live'));
  if (!await checkPublicTarget({ url: HOME })) throw new Error('The WRN homepage did not pass verification.');
  if (preview) {
    let checked = 0;
    for (const post of candidates) {
      if (!await checkOriginal(post.original)) continue;
      const rendered = `\n    ${post.text.replaceAll('\n', '\n    ')}\n`;
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, rendered);
      else console.log(rendered);
      if (++checked === 4) break;
    }
    console.log(`${checked} verified digest candidates.`);
    if (checked < 3) console.log('::warning::Fewer than three digest candidates passed all checks.');
    return;
  }

  const outcome = await runSlot({
    platform, slot, candidates, ledger,
    makePublisher: async (post) => {
      await liveSlot();
      return platform === 'mastodon' ? mastodonPublisher(secret, post)
        : (await import('./bluesky-app.mjs')).blueskyAppPublisher(secret);
    },
  });
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n- ${platform} · ${slot} · ${outcome.state}\n`);
  await reportDay(platform, slot, ledger);
  if (['pending-review', 'reserved-post-unavailable'].includes(outcome.state)) {
    throw new Error('Delivery requires manual reconciliation. Read the durable reservations before retrying.');
  }
  if (outcome.state === 'no-eligible-post') console.log(`::warning::${platform} ${slot}: no verified new English post.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
