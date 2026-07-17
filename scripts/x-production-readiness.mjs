import crypto from 'node:crypto';
import fs from 'node:fs';

const endpoint = 'https://api.x.com/2/users/me';
const text = (value) => String(value ?? '').trim();
const encode = (value) => encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

export function credentialState(env = {}) {
  const credentials = {
    consumerKey: text(env.BETPRO_X_CONSUMER_KEY),
    consumerSecret: text(env.BETPRO_X_CONSUMER_SECRET),
    accessToken: text(env.BETPRO_X_ACCESS_TOKEN),
    accessTokenSecret: text(env.BETPRO_X_ACCESS_TOKEN_SECRET)
  };
  const blockers = [];
  if (!credentials.consumerKey) blockers.push('X_CONSUMER_KEY_REQUIRED');
  if (!credentials.consumerSecret) blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if (!credentials.accessToken) blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if (!credentials.accessTokenSecret) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  return { ok: blockers.length === 0, blockers, credentials };
}

export function authorizationHeader(credentials, options = {}) {
  const oauth = {
    oauth_consumer_key: credentials.consumerKey,
    oauth_nonce: text(options.nonce) || crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: text(options.timestamp) || String(Math.floor(Date.now() / 1000)),
    oauth_token: credentials.accessToken,
    oauth_version: '1.0'
  };
  const normalized = Object.entries(oauth)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${encode(key)}=${encode(value)}`)
    .join('&');
  const signatureBase = ['GET', encode(endpoint), encode(normalized)].join('&');
  const signingKey = `${encode(credentials.consumerSecret)}&${encode(credentials.accessTokenSecret)}`;
  oauth.oauth_signature = crypto.createHmac('sha1', signingKey).update(signatureBase).digest('base64');
  return `OAuth ${Object.entries(oauth)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${encode(key)}="${encode(value)}"`)
    .join(', ')}`;
}

export async function verifyXProduction(env = process.env, fetchImpl = globalThis.fetch) {
  const configured = credentialState(env);
  if (!configured.ok) {
    return {
      ok: false,
      state: 'X_CREDENTIALS_MISSING',
      blockers: configured.blockers,
      externalEffectsExecuted: false,
      checkedAt: new Date().toISOString()
    };
  }

  let response;
  let payload = {};
  try {
    response = await fetchImpl(endpoint, {
      method: 'GET',
      headers: { authorization: authorizationHeader(configured.credentials) }
    });
    try { payload = await response.json(); } catch {}
  } catch (error) {
    return {
      ok: false,
      state: 'X_NETWORK_CHECK_FAILED',
      blockers: ['X_NETWORK_CHECK_FAILED'],
      error: text(error?.message || error),
      externalEffectsExecuted: false,
      checkedAt: new Date().toISOString()
    };
  }

  const accountId = text(payload?.data?.id);
  const username = text(payload?.data?.username);
  const ok = response.ok && Boolean(accountId);
  return {
    ok,
    state: ok ? 'X_READY_FOR_APPROVED_PUBLICATION' : 'X_API_AUTH_REJECTED',
    blockers: ok ? [] : ['X_API_AUTH_REJECTED'],
    httpStatus: response.status,
    account: ok ? { id: accountId, username: username || null } : null,
    apiErrors: Array.isArray(payload?.errors)
      ? payload.errors.slice(0, 3).map((entry) => ({ title: text(entry?.title), detail: text(entry?.detail), type: text(entry?.type) }))
      : [],
    externalEffectsExecuted: false,
    checkedAt: new Date().toISOString()
  };
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const result = await verifyXProduction();
  fs.writeFileSync('x-production-readiness.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
