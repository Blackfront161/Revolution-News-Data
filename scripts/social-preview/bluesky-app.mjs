import { BLUESKY_HANDLE, WRN_DID } from './delivery.mjs';

export async function blueskyAppPublisher(password, request = fetch) {
  if (!password) throw new Error('The digest environment is missing WRN_BLUESKY_APP_PASSWORD.');
  const signal = () => AbortSignal.timeout(10000);
  const document = await request(`https://plc.directory/${WRN_DID}`, { redirect: 'error', signal: signal() });
  if (!document.ok) throw new Error(`Bluesky identity resolution returned HTTP ${document.status}.`);
  const identity = await document.json();
  const pds = identity.service?.find(({ id, type }) => id === '#atproto_pds' && type === 'AtprotoPersonalDataServer');
  if (identity.id !== WRN_DID || !identity.alsoKnownAs?.includes(`at://${BLUESKY_HANDLE}`) || typeof pds?.serviceEndpoint !== 'string') {
    throw new Error('Bluesky directory did not verify the configured WRN DID and handle.');
  }
  const service = new URL(pds.serviceEndpoint);
  if (!/^https:\/\/(?:bsky\.social|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.host\.bsky\.network)\/$/.test(service.href)) {
    throw new Error('The configured WRN account is not on an approved Bluesky PDS.');
  }

  async function post(path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await request(new URL(path, service), {
      method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: signal(),
    });
    if (!response.ok) throw new Error(`Bluesky returned HTTP ${response.status}.`);
    return response.json();
  }

  const session = await post('/xrpc/com.atproto.server.createSession', { identifier: BLUESKY_HANDLE, password });
  if (session.did !== WRN_DID || session.handle !== BLUESKY_HANDLE || session.active === false || typeof session.accessJwt !== 'string') {
    throw new Error('The Bluesky app session did not match the WRN account.');
  }
  // Check the scope on the token returned directly by the verified PDS over HTTPS.
  let claims;
  try {
    const segments = session.accessJwt.split('.');
    if (segments.length === 3) claims = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'));
  } catch { /* Reject invalid session data below without printing it. */ }
  if (claims?.sub !== WRN_DID || claims.scope !== 'com.atproto.appPass') {
    throw new Error('Bluesky requires a dedicated standard app password with direct messages disabled.');
  }
  return ({ body }) => post('/xrpc/com.atproto.repo.createRecord', body, session.accessJwt);
}
