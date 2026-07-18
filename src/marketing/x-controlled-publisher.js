import { createHmac, randomBytes } from 'node:crypto';

const X_POST_URL = 'https://api.x.com/2/tweets';
const text = (value) => String(value ?? '').trim();
const percentEncode = (value) => encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

function requiredOAuthSecrets(env = {}) {
  return {
    consumerKey: text(env.BETPRO_X_CONSUMER_KEY),
    consumerSecret: text(env.BETPRO_X_CONSUMER_SECRET),
    accessToken: text(env.BETPRO_X_ACCESS_TOKEN),
    accessTokenSecret: text(env.BETPRO_X_ACCESS_TOKEN_SECRET)
  };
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
  if (text(input.state).toUpperCase() !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (input.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
  if (!text(input.approvedBy)) blockers.push('APPROVER_REQUIRED');
  if (!text(input.approvalReference)) blockers.push('APPROVAL_REFERENCE_REQUIRED');
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (input.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');
  return { ok: blockers.length === 0, blockers, content, replyToPostId: text(input.replyToPostId) || null, credentials };
}

export function buildOAuth1Authorization(method, url, credentials, options = {}) {
  const oauth = {
    oauth_consumer_key: credentials.consumerKey,
    oauth_nonce: text(options.nonce) || randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: text(options.timestamp) || String(Math.floor(Date.now() / 1000)),
    oauth_token: credentials.accessToken,
    oauth_version: '1.0'
  };
  const normalized = Object.entries(oauth).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`).join('&');
  const base = [method.toUpperCase(), percentEncode(url), percentEncode(normalized)].join('&');
  const key = `${percentEncode(credentials.consumerSecret)}&${percentEncode(credentials.accessTokenSecret)}`;
  oauth.oauth_signature = createHmac('sha1', key).update(base).digest('base64');
  return `OAuth ${Object.entries(oauth).sort(([a], [b]) => a.localeCompare(b)).map(([keyName, value]) => `${percentEncode(keyName)}="${percentEncode(value)}"`).join(', ')}`;
}

export async function publishApprovedXPost(input = {}, env = {}, options = {}) {
  const validation = validateXPublication(input, env);
  if (!validation.ok) return { ok: false, channel: 'X', blockers: validation.blockers, externalEffectsExecuted: false };
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const body = { text: validation.content };
  if (validation.replyToPostId) body.reply = { in_reply_to_tweet_id: validation.replyToPostId };
  const response = await fetchImpl(X_POST_URL, {
    method: 'POST',
    headers: { authorization: buildOAuth1Authorization('POST', X_POST_URL, validation.credentials, options), 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  let payload = {};
  try { payload = await response.json(); } catch {}
  if (!response.ok || !text(payload?.data?.id)) return { ok: false, channel: 'X', blockers: ['X_API_REJECTED_PUBLICATION'], httpStatus: response.status, externalEffectsExecuted: false };
  return { ok: true, channel: 'X', postId: text(payload.data.id), replyToPostId: validation.replyToPostId, externalEffectsExecuted: true };
}

export default { validateXPublication, buildOAuth1Authorization, publishApprovedXPost };
