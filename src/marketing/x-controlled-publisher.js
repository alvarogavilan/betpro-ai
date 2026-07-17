const X_POST_URL = 'https://api.x.com/2/tweets';

function text(value) {
  return String(value ?? '').trim();
}

function enabled(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}

export function validateXPublication(input = {}, env = {}) {
  const blockers = [];
  const content = text(input.content);
  const approvalReference = text(input.approvalReference);
  const approvedBy = text(input.approvedBy);
  const evidenceReference = text(input.evidenceReference || input.sourcePackId || input.evidenceHash);
  const state = text(input.state).toUpperCase();

  if (!enabled(env.BETPRO_X_PUBLISHING_ENABLED)) blockers.push('X_PUBLISHING_NOT_ENABLED');
  if (!text(env.BETPRO_X_USER_ACCESS_TOKEN)) blockers.push('X_USER_ACCESS_TOKEN_REQUIRED');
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
    blockers
  };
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

  let response;
  let payload = {};
  try {
    response = await fetchImpl(X_POST_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${text(env.BETPRO_X_USER_ACCESS_TOKEN)}`,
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

export default { validateXPublication, publishApprovedXPost };
