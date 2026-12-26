import assert from 'node:assert/strict';
import test from 'node:test';
import { blueskyAppPublisher } from './bluesky-app.mjs';
import { BLUESKY_HANDLE, WRN_DID } from './delivery.mjs';
import { configuredPlatforms, digestCandidates, isCoolingDown, runSlot, scheduledSlot } from './digest.mjs';

const firstTitle = 'Local communities work together to protect public lands and clean water';
const secondTitle = 'Faith leaders speak out after a month of protests across the United States';
const now = Date.parse('2026-12-10T12:20:00Z');
const row = (path, options = {}) => ({
  link: `https://truthout.org/articles/${path}/`, title: firstTitle,
  quelleName: 'Truthout', language: 'und', editorialReview: false,
  pubDate: '2026-12-10T04:00:00Z', ...options,
});

test('normalizes the platform input and enforces four checkable Singapore time slots', () => {
  assert.deepEqual(configuredPlatforms('bluesky,mastodon'), ['mastodon', 'bluesky']);
  assert.throws(() => configuredPlatforms('both'), /Set WRN/);
  assert.throws(() => configuredPlatforms('mastodon,mastodon'), /Set WRN/);
  assert.equal(scheduledSlot('2026-12-10T12:19:00Z', now), '2026-12-10/4');
  assert.equal(scheduledSlot('2026-12-10T17:45:00Z', Date.parse('2026-12-10T17:55:00Z')), '2026-12-11/1');
  assert.throws(() => scheduledSlot('2026-12-10T12:19:00Z', Date.parse('2026-12-10T16:00:00Z')), /expired/);
  assert.throws(() => scheduledSlot('2026-12-10T05:00:00Z', now), /expired/);
});

test('selects only fresh source-bound English headlines with complete eligible metadata', () => {
  const posts = digestCandidates([
    row('older', { title: secondTitle, pubDate: '2026-12-09T07:00:00Z' }),
    row('first'), row('same-headline', { pubDate: '2026-12-10T03:00:00Z' }),
    row('french', { language: 'en', title: 'Manifestation pour défendre les droits des travailleurs à Paris' }),
    row('pending-editorial', { title: 'A separate English report about working conditions in public schools', editorialReview: true }),
    row('rights-review', { title: 'Another English report about working conditions in public schools', rightsReview: 'manual' }),
    row('metadata-only', { title: 'A new English report about working conditions in public schools', importMode: 'metadata-only' }),
    row('withdrawn', { title: 'This English report says workers are demanding access to clean water', status: 'withdrawn' }),
    row('wrong-domain', { link: 'https://example.com/news/story', title: 'Community groups speak out about transport funding in the capital' }),
    row('old', { title: 'Community groups speak out about local transport funding in the capital', pubDate: '2026-12-08T12:00:00Z' }),
    row('future', { title: 'District leaders speak out about local transport funding in the capital', pubDate: '2026-12-11T12:00:00Z' }),
  ], now);
  assert.deepEqual(posts.map(({ text }) => text.split('\n')[0]), [firstTitle, secondTitle]);
  assert.equal(posts[0].text, `${firstTitle}\n\nSource: Truthout\n\nhttps://solinaridao.com/`);
});

test('a slot retries the same selection before reservation and never sends twice', async () => {
  const [post, next] = digestCandidates([row('first'), row('second', { title: secondTitle })], now);
  const reservations = new Set();
  const headlines = new Map();
  let slotPost;
  let calls = 0;
  let deliveryStatus = 'sent';
  const ledger = {
    async slotPost() { return slotPost; },
    async claimSlot(_, __, id) { slotPost ??= id; return slotPost === id; },
    async headlinePost(_, id) { return headlines.get(id); },
    async claimHeadline(_, id, postId) { headlines.set(id, postId); return true; },
    async deliveryRecord(key) { return reservations.has(key) ? { status: deliveryStatus } : null; },
    async exists(key) { return reservations.has(key); },
    async reserve(key) { reservations.add(key); return 'sha'; },
    async confirm() {},
  };
  const args = {
    platform: 'mastodon', slot: '2026-12-10/4', candidates: [post, next], ledger,
    verify: async () => true,
    makePublisher: async () => async () => { calls++; return { id: '123' }; },
  };
  await assert.rejects(runSlot({ ...args, makePublisher: async () => { throw Error('expired credentials'); } }), /expired credentials/);
  assert.equal(slotPost, undefined);
  slotPost = post.id;
  assert.equal((await runSlot({ ...args, candidates: [next, post] })).state, 'sent');
  assert.equal((await runSlot(args)).state, 'already-reserved');
  deliveryStatus = 'pending';
  assert.equal((await runSlot(args)).state, 'pending-review');
  assert.equal((await runSlot({ ...args, candidates: [{ ...post, id: 'a'.repeat(64) }], ledger: {
    ...ledger, async slotPost() { return null; },
  } })).state, 'no-eligible-post');
  assert.equal(calls, 1);
});

test('the spacing check uses the last attempt even if it crosses midnight in Singapore', async () => {
  const ledger = {
    async slotPost(platform, slot) {
      assert.equal(platform, 'bluesky');
      assert.equal(slot, '2026-12-10/4');
      return '123';
    },
    async deliveryRecord() { return { status: 'pending', attemptedAt: '2026-12-10T15:45:00Z' }; },
  };
  assert.equal(await isCoolingDown('bluesky', '2026-12-11/1', ledger, Date.parse('2026-12-10T16:20:00Z')), true);
  assert.equal(await isCoolingDown('bluesky', '2026-12-11/1', ledger, Date.parse('2026-12-10T17:20:00Z')), false);
});

test('Bluesky checks DID and handle before sending to the verified PDS', async () => {
  const calls = [];
  const domain = 'https://test.us-east.host.bsky.network';
  const token = (scope) => `header.${Buffer.from(JSON.stringify({ sub: WRN_DID, scope })).toString('base64url')}.signature`;
  const accessJwt = token('com.atproto.appPass');
  const fakeRequest = async (url, options) => {
    calls.push([String(url), options]);
    if (String(url).startsWith('https://plc.directory/')) return Response.json({
      id: WRN_DID, alsoKnownAs: [`at://${BLUESKY_HANDLE}`],
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: domain }],
    });
    return Response.json({ did: WRN_DID, handle: BLUESKY_HANDLE, accessJwt });
  };
  const send = await blueskyAppPublisher('test-app-password', fakeRequest);
  await send({ body: { repo: WRN_DID } });
  assert.equal(calls[0][1].headers, undefined);
  assert.equal(calls[1][0], `${domain}/xrpc/com.atproto.server.createSession`);
  assert.equal(calls[2][0], `${domain}/xrpc/com.atproto.repo.createRecord`);
  assert.equal(calls[2][1].headers.Authorization, `Bearer ${accessJwt}`);
  await assert.rejects(blueskyAppPublisher('test-app-password', async (url, opts) => {
    if (String(url).startsWith('https://plc.directory/')) return fakeRequest(url, opts);
    return Response.json({ did: WRN_DID, handle: 'another.bsky.social', accessJwt: 'test-token' });
  }), /did not match/);
  await assert.rejects(blueskyAppPublisher('test-app-password', async (url, opts) => {
    if (String(url).startsWith('https://plc.directory/')) return fakeRequest(url, opts);
    return Response.json({ did: WRN_DID, handle: BLUESKY_HANDLE, accessJwt: token('com.atproto.appPassPrivileged') });
  }), /direct messages disabled/);
});
