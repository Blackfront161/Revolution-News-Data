const COLLECTION = 'app.bsky.feed.post';
export const WRN_DID = 'did:plc:ppichy3vtbmvwgbapqvouc6i';
export const BLUESKY_HANDLE = 'wrnblackfront.bsky.social';
const TID_ALPHABET = '234567abcdefghijklmnopqrstuvwxyz';
const LEDGER_BRANCH = 'wrn-social-delivery';
const CONTENTS = 'https://api.github.com/repos/Blackfront161/Revolution-News-Data/contents/';

function recordKey(post) {
  const publicationMicros = BigInt(Date.parse(post.published)) * 1000n;
  const offset = BigInt(`0x${post.id.slice(0, 8)}`) % 1024000n;
  let value = (publicationMicros << 10n) + offset;
  let key = '';
  for (let digit = 0; digit < 13; digit += 1) {
    key = TID_ALPHABET[Number(value & 31n)] + key;
    value >>= 5n;
  }
  return key;
}

export function apiRequests(post, createdAt = new Date().toISOString()) {
  return {
    mastodon: {
      method: 'POST',
      path: '/api/v1/statuses',
      headers: { 'Idempotency-Key': `wrn-${post.id}` },
      body: { status: post.text, visibility: 'public', language: post.languages[0] },
    },
    bluesky: {
      method: 'POST',
      path: '/xrpc/com.atproto.repo.createRecord',
      body: {
        repo: WRN_DID,
        collection: COLLECTION,
        rkey: recordKey(post),
        validate: true,
        record: {
          $type: COLLECTION, text: post.text, langs: post.languages, facets: post.facets, createdAt,
        },
      },
    },
  };
}

// Publishers receive the request description through an authenticated transport.
// Reserve durably before sending. A pending entry is never retried automatically.
export async function deliver(posts, ledger, publishers) {
  const outcomes = [];
  for (const post of posts) {
    for (const [platform, request] of Object.entries(apiRequests(post))) {
      const send = publishers[platform];
      if (!send) continue;
      const key = `${platform}/${post.id}`;
      const reservation = await ledger.reserve(key);
      if (!reservation) {
        outcomes.push({ key, state: 'already-reserved' });
        continue;
      }
      try {
        const response = await send(request);
        const receipt = platform === 'mastodon' ? response?.id : response?.uri;
        const expectedUri = `at://${WRN_DID}/${COLLECTION}/${request.body.rkey}`;
        if (platform === 'mastodon' ? !/^\d+$/.test(receipt) : receipt !== expectedUri) {
          throw new Error('Unconfirmed publication.');
        }
        await ledger.confirm(key, reservation, receipt);
        outcomes.push({ key, state: 'sent' });
      } catch {
        outcomes.push({ key, state: 'pending-review' });
      }
    }
  }
  return outcomes;
}

export function gitHubLedger(token, request = fetch) {
  if (!token) throw new Error('A GitHub job token is required for the delivery ledger.');
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  function endpoint(key) {
    if (!/^(mastodon|bluesky)\/[a-f0-9]{64}$/.test(key)) throw new Error('Invalid delivery key.');
    return `${CONTENTS}deliveries/${key}.json`;
  }

  function read(url) {
    return request(`${url}?ref=${LEDGER_BRANCH}`, { headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
  }

  function write(url, state, sha) {
    const content = Buffer.from(JSON.stringify(state) + '\n').toString('base64');
    return request(url, {
      method: 'PUT', headers, redirect: 'error', signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ branch: LEDGER_BRANCH, message: `Record social delivery ${state.status}`, content, sha }),
    });
  }

  async function exists(key) {
    const response = await read(endpoint(key));
    if (response.status === 200) return true;
    if (response.status === 404) return false;
    throw new Error(`Cannot read delivery ledger (HTTP ${response.status}).`);
  }

  async function deliveryRecord(key) {
    const response = await read(endpoint(key));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Cannot read delivery record (HTTP ${response.status}).`);
    const { content } = await response.json();
    const record = JSON.parse(Buffer.from(content, 'base64').toString('utf8'));
    if (!['pending', 'sent'].includes(record.status)) throw new Error('Invalid delivery status.');
    return record;
  }

  function slotEndpoint(platform, slot) {
    if (!/^(mastodon|bluesky)$/.test(platform) || !/^\d{4}-\d{2}-\d{2}\/[1-4]$/.test(slot)) {
      throw new Error('Invalid delivery slot.');
    }
    return `${CONTENTS}slots/${platform}/${slot}.json`;
  }

  function headlineEndpoint(platform, headlineId) {
    if (!/^(mastodon|bluesky)$/.test(platform) || !/^[a-f0-9]{64}$/.test(headlineId)) {
      throw new Error('Invalid delivery headline.');
    }
    return `${CONTENTS}headlines/${platform}/${headlineId}.json`;
  }

  async function binding(url) {
    const response = await read(url);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Cannot read delivery binding (HTTP ${response.status}).`);
    const { content } = await response.json();
    const { postId } = JSON.parse(Buffer.from(content, 'base64').toString('utf8'));
    if (!/^[a-f0-9]{64}$/.test(postId)) throw new Error('Invalid post ID in delivery binding.');
    return postId;
  }

  async function claim(url, postId) {
    if (!/^[a-f0-9]{64}$/.test(postId)) throw new Error('Invalid post ID for delivery binding.');
    const previous = await binding(url);
    if (previous) return previous === postId;
    const response = await write(url, { status: 'binding reserved', postId });
    if (response.status === 201) return true;
    if ([409, 422].includes(response.status)) {
      const claimed = await binding(url);
      if (claimed) return claimed === postId;
    }
    throw new Error(`Cannot reserve delivery binding (HTTP ${response.status}).`);
  }

  return {
    exists,
    deliveryRecord,
    slotPost: (platform, slot) => binding(slotEndpoint(platform, slot)),
    claimSlot: (platform, slot, postId) => claim(slotEndpoint(platform, slot), postId),
    headlinePost: (platform, headlineId) => binding(headlineEndpoint(platform, headlineId)),
    claimHeadline: (platform, headlineId, postId) => claim(headlineEndpoint(platform, headlineId), postId),
    async reserve(key) {
      const url = endpoint(key);
      if (await exists(key)) return null;
      const pending = await write(url, { status: 'pending', attemptedAt: new Date().toISOString() });
      if (pending.status === 201) {
        const result = await pending.json();
        if (result?.content?.sha) return result.content.sha;
      }
      if ([409, 422].includes(pending.status) && (await read(url)).status === 200) return null;
      throw new Error(`Cannot reserve delivery (HTTP ${pending.status}).`);
    },
    async confirm(key, sha, receipt) {
      const result = await write(endpoint(key), { status: 'sent', receipt, attemptedAt: new Date().toISOString() }, sha);
      if (result.status !== 200) throw new Error(`Cannot confirm delivery (HTTP ${result.status}).`);
    },
  };
}
