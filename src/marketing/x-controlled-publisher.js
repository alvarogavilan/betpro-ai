import { createHmac, randomBytes } from 'node:crypto';

const X_POST_URL = 'https://api.x.com/2/tweets';

function text(value) {
  return String(value ?? '').trim();
}

function percentEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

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
  const approvalReference = text(input.approvalReference);
  const approvedBy = text(input.approvedBy);
  const evidenceReference = text(input.evidenceReference || input.sourcePackId || input.evidenceHash);
  const state = text(input.state).toUpperCase();
  const credentials = requiredOAuthSecrets(env);

  if (!credentials.consumerKey) blockers.push('X_CONSUMER_KEY_REQUIRED');
  if (!credentials.consumerSecret) blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if (!credentials.accessToken) blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if (!credentials.accessTokenSecret) blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  if (!content) blockers.push('X_CONTENT_REQUIRED');
  if (content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (state !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (input.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
  if (!approvedBy) blockers.push('APPROVER_REQUIRED');
  if (!approvalReference) blockers.push('APPROVAL_REFERENCE_REQUIRED');
  if (!evidenceReference) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (input.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');
  if (input.channel && text(input.channel).toUpperCase() !== 'X') blockers.push('X_CHANNEL_REQUIRED');

  return {
    ok: blockers.length === 0,
    content,
    approvedBy,
    approvalReference,
    evidenceReference,
    credentials,
    blockers
  };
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

  const normalizedParameters = Object.entries(oauth)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`)
    .join('&');
  const signatureBase = [method.toUpperCase(), percentEncode(url), percentEncode(normalizedParameters)].join('&');
  const signingKey = `${percentEncode(credentials.consumerSecret)}&${percentEncode(credentials.accessTokenSecret)}`;
  oauth.oauth_signature = createHmac('sha1', signingKey).update(signatureBase).digest('base64');

  return `OAuth ${Object.entries(oauth)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${percentEncode(key)}="${percentEncode(value)}"`)
    .join(', ')}`;
}

export async function publishApprovedXPost(input = {}, env = {}, options = {}) {
  const validation = validateXPublication(input, env);
  const now = options.now || new Date().toISOString();

  if (!validation.ok) {
    return {
      ok: false,
      state: 'X_PUBLICATION_BLOCKED',
      blockers: validation.blockers,
      externalEffectsExecuted: false,
      auditedAt: now
    };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      state: 'X_PUBLICATION_FAILED',
      blockers: ['FETCH_IMPLEMENTATION_REQUIRED'],
      externalEffectsExecuted: false,
      auditedAt: now
    };
  }

  const authorization = buildOAuth1Authorization('POST', X_POST_URL, validation.credentials, {
    nonce: options.nonce,
    timestamp: options.timestamp
  });

  let response;
  let payload = {};
  try {
    response = await fetchImpl(X_POST_URL, {
      method: 'POST',
      headers: {
        authorization,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ text: validation.content })
    });
    try { payload = await response.json(); } catch { payload = {}; }
  } catch (error) {
    return {
      ok: false,
      state: 'X_PUBLICATION_FAILED',
      blockers: ['X_NETWORK_ERROR'],
      error: text(error?.message || error),
      externalEffectsExecuted: false,
      auditedAt: now
    };
  }

  if (!response?.ok || !text(payload?.data?.id)) {
    return {
      ok: false,
      state: 'X_PUBLICATION_FAILED',
      httpStatus: Number(response?.status || 0),
      blockers: ['X_API_REJECTED_PUBLICATION'],
      error: payload?.detail || payload?.title || payload?.errors || null,
      externalEffectsExecuted: false,
      auditedAt: now
    };
  }

  return {
    ok: true,
    state: 'X_PUBLISHED_AFTER_HUMAN_APPROVAL',
    postId: text(payload.data.id),
    content: validation.content,
    approvedBy: validation.approvedBy,
    approvalReference: validation.approvalReference,
    evidenceReference: validation.evidenceReference,
    humanReviewApproved: true,
    externalEffectsExecuted: true,
    publishedAt: now
  };
}

export default { validateXPublication, buildOAuth1Authorization, publishApprovedXPost };
