const X_POST_URL = 'https://api.x.com/2/tweets';
const text = (value) => String(value ?? '').trim();
const percentEncode = (value) => encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
const encoder = new TextEncoder();
const PROHIBITED_CLAIMS = /(?:apuesta\s+segura|ganancia\s+garantizada|100\s*%\s*segur|sin\s+riesgo|dinero\s+f[aá]cil|guaranteed\s+(?:win|profit)|risk[- ]free)/i;

function enabled(value) { return value === true || text(value).toLowerCase() === 'true'; }
function requiredOAuthSecrets(env = {}) {
  return {
    consumerKey: text(env.BETPRO_X_CONSUMER_KEY),
    consumerSecret: text(env.BETPRO_X_CONSUMER_SECRET),
    accessToken: text(env.BETPRO_X_ACCESS_TOKEN),
    accessTokenSecret: text(env.BETPRO_X_ACCESS_TOKEN_SECRET)
  };
}
function safeXApiError(payload = {}) {
  const detail = text(payload?.detail || payload?.error || payload?.title || payload?.errors?.[0]?.message);
  const type = text(payload?.type || payload?.errors?.[0]?.code);
  return {
    title: text(payload?.title) || null,
    detail: detail ? detail.slice(0, 240) : null,
    type: type ? type.slice(0, 160) : null
  };
}

function rotateLeft(value, bits) { return ((value << bits) | (value >>> (32 - bits))) >>> 0; }
function sha1(input) {
  const bytes = input instanceof Uint8Array ? input : encoder.encode(String(input));
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const words = new Uint32Array(80);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(offset + index * 4, false);
    for (let index = 16; index < 80; index += 1) words[index] = rotateLeft(words[index - 3] ^ words[index - 8] ^ words[index - 14] ^ words[index - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let index = 0; index < 80; index += 1) {
      let f, k;
      if (index < 20) { f = (b & c) | ((~b) & d); k = 0x5a827999; }
      else if (index < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (index < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (rotateLeft(a, 5) + f + e + k + words[index]) >>> 0;
      e = d; d = c; c = rotateLeft(b, 30); b = a; a = temp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  const digest = new Uint8Array(20);
  const digestView = new DataView(digest.buffer);
  [h0, h1, h2, h3, h4].forEach((value, index) => digestView.setUint32(index * 4, value, false));
  return digest;
}
function hmacSha1(key, message) {
  let keyBytes = encoder.encode(String(key));
  if (keyBytes.length > 64) keyBytes = sha1(keyBytes);
  const paddedKey = new Uint8Array(64); paddedKey.set(keyBytes);
  const innerPad = new Uint8Array(64), outerPad = new Uint8Array(64);
  for (let index = 0; index < 64; index += 1) { innerPad[index] = paddedKey[index] ^ 0x36; outerPad[index] = paddedKey[index] ^ 0x5c; }
  const messageBytes = encoder.encode(String(message));
  const inner = new Uint8Array(innerPad.length + messageBytes.length); inner.set(innerPad); inner.set(messageBytes, innerPad.length);
  const innerDigest = sha1(inner);
  const outer = new Uint8Array(outerPad.length + innerDigest.length); outer.set(outerPad); outer.set(innerDigest, outerPad.length);
  return sha1(outer);
}
function base64(bytes) { let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); }
function nonce() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function approvalMode(input = {}, env = {}, blockers = []) {
  const state = text(input.state).toUpperCase();
  const human = state === 'PENDING_HUMAN_REVIEW' && input.humanReviewApproved === true && text(input.approvedBy) && text(input.approvalReference);
  const ceoOverride = state === 'CEO_MANUAL_OVERRIDE' && input.humanReviewApproved === true && text(input.approvedBy).toUpperCase() === 'CEO_MANUAL_OVERRIDE' && text(input.approvalReference);
  const automaticRequested = state === 'PENDING_AUTOMATIC_POLICY' || input.automaticPolicyApproved === true;
  const automatic = enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED) && state === 'PENDING_AUTOMATIC_POLICY' && input.automaticPolicyApproved === true && text(input.automaticPolicyReference);
  if (ceoOverride) return 'CEO_MANUAL_OVERRIDE';
  if (human) return 'HUMAN';
  if (automatic) return 'AUTOMATIC_POLICY';
  if (automaticRequested && !enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)) blockers.push('X_AUTOMATIC_POLICY_DISABLED');
  if (automaticRequested && !text(input.automaticPolicyReference)) blockers.push('X_AUTOMATIC_POLICY_REFERENCE_REQUIRED');
  if (!automaticRequested) {
    if (state !== 'PENDING_HUMAN_REVIEW' && state !== 'CEO_MANUAL_OVERRIDE') blockers.push('PENDING_HUMAN_REVIEW_OR_CEO_MANUAL_OVERRIDE_REQUIRED');
    if (input.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
    if (!text(input.approvedBy)) blockers.push('APPROVER_REQUIRED');
    if (!text(input.approvalReference)) blockers.push('APPROVAL_REFERENCE_REQUIRED');
    if (state === 'CEO_MANUAL_OVERRIDE' && text(input.approvedBy).toUpperCase() !== 'CEO_MANUAL_OVERRIDE') blockers.push('CEO_MANUAL_OVERRIDE_APPROVER_REQUIRED');
  }
  if (!human && !ceoOverride && !automatic) blockers.push('X_APPROVAL_MODE_REQUIRED');
  return null;
}
export function validateXPublication(input = {}, env = {}) {
  const blockers = [];
  const content = text(input.content);
  const credentials = requiredOAuthSecrets(env);
  if (!credentials.consumerKey) blockers.push('X_CONSUMER_KEY_REQUIRED');
  if (!credentials.consumerSecret) blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if (!credentials.accessToken) blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if (!credentials.accessTokenSecret) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  if (!content) blockers.push('X_CONTENT_REQUIRED');
  if (content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (PROHIBITED_CLAIMS.test(content)) blockers.push('X_PROHIBITED_MARKETING_CLAIM');
  const mode = approvalMode(input, env, blockers);
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (input.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');
  return { ok: blockers.length === 0, blockers: [...new Set(blockers)], content, approvalMode: mode, replyToPostId: text(input.replyToPostId) || null, credentials };
}
export function buildOAuth1Authorization(method, url, credentials, options = {}) {
  const oauth = { oauth_consumer_key: credentials.consumerKey, oauth_nonce: text(options.nonce) || nonce(), oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: text(options.timestamp) || String(Math.floor(Date.now() / 1000)), oauth_token: credentials.accessToken, oauth_version: '1.0' };
  // OAuth 1.0a requires every request parameter (including a GET request's query string, e.g.
  // the recent-search endpoint's `query`/`max_results`/field-selector params) in the signature
  // base string -- but NOT in the Authorization header itself. `queryParams` is signature-only.
  const queryParams = options.queryParams && typeof options.queryParams === 'object' ? options.queryParams : {};
  const signedParams = { ...oauth, ...queryParams };
  const normalized = Object.entries(signedParams).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`).join('&');
  const signatureBase = [method.toUpperCase(), percentEncode(url), percentEncode(normalized)].join('&');
  const signingKey = `${percentEncode(credentials.consumerSecret)}&${percentEncode(credentials.accessTokenSecret)}`;
  oauth.oauth_signature = base64(hmacSha1(signingKey, signatureBase));
  return `OAuth ${Object.entries(oauth).sort(([a], [b]) => a.localeCompare(b)).map(([keyName, value]) => `${percentEncode(keyName)}="${percentEncode(value)}"`).join(', ')}`;
}
export async function publishApprovedXPost(input = {}, env = {}, options = {}) {
  const validation = validateXPublication(input, env);
  if (!validation.ok) return { ok: false, channel: 'X', blockers: validation.blockers, externalEffectsExecuted: false };
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const body = { text: validation.content };
  if (validation.replyToPostId) body.reply = { in_reply_to_tweet_id: validation.replyToPostId };
  const response = await fetchImpl(X_POST_URL, { method: 'POST', headers: { authorization: buildOAuth1Authorization('POST', X_POST_URL, validation.credentials, options), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok || !text(payload?.data?.id)) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_PUBLICATION_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, channel: 'X', blockers: ['X_API_REJECTED_PUBLICATION'], httpStatus: response.status, apiError, externalEffectsExecuted: false };
  }
  return { ok: true, channel: 'X', postId: text(payload.data.id), approvalMode: validation.approvalMode, replyToPostId: validation.replyToPostId, externalEffectsExecuted: true };
}
// 2026-09-13 (explicit CEO order, real production incident: the same pick posted to X four
// times before x-publish-idempotency.js closed the underlying cross-path duplicate bug -- the
// CEO needs a real, targeted way to remove a specific already-published post by its exact,
// CEO-supplied ID, never a self-directed "find and delete duplicates" scan that could guess
// wrong on a live public account). Deletion is real and irreversible on X's side, so this never
// searches or infers which post to remove -- it only ever acts on an id the caller already knows.
export async function deleteApprovedXPost(postId = '', env = {}, options = {}) {
  const id = text(postId);
  if (!id) return { ok: false, channel: 'X', blockers: ['X_POST_ID_REQUIRED'], externalEffectsExecuted: false };
  const credentials = requiredOAuthSecrets(env);
  const missing = ['consumerKey', 'consumerSecret', 'accessToken', 'accessTokenSecret'].filter((key) => !credentials[key]);
  if (missing.length) return { ok: false, channel: 'X', blockers: missing.map((key) => `X_${key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_REQUIRED`), externalEffectsExecuted: false };
  const url = `${X_POST_URL}/${id}`;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const response = await fetchImpl(url, { method: 'DELETE', headers: { authorization: buildOAuth1Authorization('DELETE', url, credentials, options) } });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok || payload?.data?.deleted !== true) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_DELETION_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, channel: 'X', blockers: ['X_API_REJECTED_DELETION'], httpStatus: response.status, apiError, externalEffectsExecuted: false };
  }
  return { ok: true, channel: 'X', postId: id, deleted: true, externalEffectsExecuted: true };
}
// 2026-09-16 (real CEO report: "Twitter no hay manera que mejore?... necesitamos seguidores ya").
// Confirmed by a full-repo search: no file anywhere touches the X profile bio or pinned tweet --
// a classic near-zero-conversion cause for a brand-new account (someone lands on the profile from
// a reply/mention, sees an empty bio and no pinned tweet, and has no reason to follow). This is a
// real, irreversible, public-facing action on the live account, so it follows the exact same
// fail-closed shape as deleteApprovedXPost() above: it never invents or auto-approves the bio
// text itself -- it only ever sets the exact text explicitly supplied by the caller (the CEO
// approves the copy once; this just executes it). Profile bio updates are a v1.1 endpoint (X's v2
// API has no general profile-update route), which signs its form-encoded body params into the
// OAuth1 signature base string -- unlike the JSON-body v2 calls above, where the body is never
// part of the signature.
const X_PROFILE_UPDATE_URL = 'https://api.x.com/1.1/account/update_profile.json';
export async function updateXProfileBio(bio = '', env = {}, options = {}) {
  const description = text(bio);
  if (!description) return { ok: false, channel: 'X', blockers: ['X_PROFILE_BIO_REQUIRED'], externalEffectsExecuted: false };
  if (description.length > 160) return { ok: false, channel: 'X', blockers: ['X_PROFILE_BIO_TOO_LONG'], externalEffectsExecuted: false };
  const credentials = requiredOAuthSecrets(env);
  const missing = ['consumerKey', 'consumerSecret', 'accessToken', 'accessTokenSecret'].filter((key) => !credentials[key]);
  if (missing.length) return { ok: false, channel: 'X', blockers: missing.map((key) => `X_${key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_REQUIRED`), externalEffectsExecuted: false };
  const params = { include_entities: 'false', skip_status: 'true', description };
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const authorization = buildOAuth1Authorization('POST', X_PROFILE_UPDATE_URL, credentials, { ...options, queryParams: params });
  const formBody = Object.entries(params).map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`).join('&');
  const response = await fetchImpl(X_PROFILE_UPDATE_URL, { method: 'POST', headers: { authorization, 'content-type': 'application/x-www-form-urlencoded' }, body: formBody });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok || !text(payload?.id_str)) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_PROFILE_UPDATE_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, channel: 'X', blockers: ['X_API_REJECTED_PROFILE_UPDATE'], httpStatus: response.status, apiError, externalEffectsExecuted: false };
  }
  return { ok: true, channel: 'X', description, externalEffectsExecuted: true };
}

// Same real CEO report as updateXProfileBio() above -- a pinned tweet is the other half of a
// brand-new profile's first impression, and no file anywhere pins one automatically. This never
// selects which post to pin on its own: it only ever pins the exact, already-published postId the
// caller supplies (the CEO picks a real, already-verified post -- e.g. a transparency/results
// post -- never a fabricated one).
function pinnedTweetsUrl(accountUserId) { return `https://api.x.com/2/users/${encodeURIComponent(accountUserId)}/pinned_tweets`; }
export async function pinApprovedXPost(postId = '', env = {}, options = {}) {
  const id = text(postId), accountUserId = text(env.BETPRO_X_ACCOUNT_USER_ID);
  const credentials = requiredOAuthSecrets(env);
  const missing = ['consumerKey', 'consumerSecret', 'accessToken', 'accessTokenSecret'].filter((key) => !credentials[key]);
  const blockers = missing.map((key) => `X_${key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_REQUIRED`);
  if (!accountUserId) blockers.push('X_ACCOUNT_USER_ID_REQUIRED');
  if (!id) blockers.push('X_POST_ID_REQUIRED');
  if (blockers.length) return { ok: false, channel: 'X', blockers, externalEffectsExecuted: false };
  const url = pinnedTweetsUrl(accountUserId), fetchImpl = options.fetchImpl || globalThis.fetch;
  const response = await fetchImpl(url, { method: 'POST', headers: { authorization: buildOAuth1Authorization('POST', url, credentials, options), 'content-type': 'application/json' }, body: JSON.stringify({ tweet_id: id }) });
  let payload = {}; try { payload = await response.json(); } catch {}
  if (!response.ok || payload?.data?.pinned !== true) {
    const apiError = safeXApiError(payload);
    console.error('BETPRO_X_PIN_REJECTED', JSON.stringify({ httpStatus: response.status, ...apiError }));
    return { ok: false, channel: 'X', blockers: ['X_API_REJECTED_PIN'], httpStatus: response.status, apiError, externalEffectsExecuted: false };
  }
  return { ok: true, channel: 'X', postId: id, pinned: true, externalEffectsExecuted: true };
}

export { PROHIBITED_CLAIMS, safeXApiError, percentEncode, requiredOAuthSecrets };
export default { validateXPublication, buildOAuth1Authorization, publishApprovedXPost, deleteApprovedXPost, updateXProfileBio, pinApprovedXPost };
