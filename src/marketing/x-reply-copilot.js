import { publishApprovedXPost, PROHIBITED_CLAIMS } from './x-controlled-publisher.js';

const text = (value) => String(value ?? '').trim();
const POST_ID = /^\d{5,30}$/;

function normalizeContext(input = {}) {
  return {
    targetPostId: text(input.targetPostId),
    targetAuthor: text(input.targetAuthor).replace(/^@/, ''),
    sourceUrl: text(input.sourceUrl),
    eventReference: text(input.eventReference),
    eventSummary: text(input.eventSummary),
    verifiedFacts: Array.isArray(input.verifiedFacts)
      ? input.verifiedFacts.map(text).filter(Boolean).slice(0, 5)
      : [],
    proposedReply: text(input.proposedReply)
  };
}

export function validateReplyDraft(input = {}) {
  const context = normalizeContext(input);
  const blockers = [];

  if (!POST_ID.test(context.targetPostId)) blockers.push('X_REPLY_TARGET_POST_ID_REQUIRED');
  if (!context.targetAuthor) blockers.push('X_REPLY_TARGET_AUTHOR_REQUIRED');
  if (!context.sourceUrl) blockers.push('X_REPLY_SOURCE_URL_REQUIRED');
  if (!context.eventReference) blockers.push('X_REPLY_EVENT_REFERENCE_REQUIRED');
  if (!context.eventSummary) blockers.push('X_REPLY_EVENT_SUMMARY_REQUIRED');
  if (!context.verifiedFacts.length) blockers.push('X_REPLY_VERIFIED_FACTS_REQUIRED');
  if (!context.proposedReply) blockers.push('X_REPLY_CONTENT_REQUIRED');
  if (context.proposedReply.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (PROHIBITED_CLAIMS.test(context.proposedReply)) blockers.push('X_PROHIBITED_MARKETING_CLAIM');
  if (/\b(?:garantizado|seguro|fijo|100\s*%)\b/i.test(context.proposedReply)) {
    blockers.push('X_REPLY_OVERCONFIDENT_CLAIM');
  }

  return {
    ok: blockers.length === 0,
    blockers: [...new Set(blockers)],
    context
  };
}

export function buildReplyReviewPacket(input = {}, options = {}) {
  const validation = validateReplyDraft(input);
  if (!validation.ok) return validation;

  const now = text(options.now) || new Date().toISOString();
  const { context } = validation;
  return {
    ok: true,
    packet: {
      id: text(input.id) || `x-reply-review-${context.targetPostId}`,
      state: 'PENDING_HUMAN_REVIEW',
      channel: 'X',
      kind: 'REPLY',
      targetPostId: context.targetPostId,
      targetAuthor: context.targetAuthor,
      sourceUrl: context.sourceUrl,
      content: context.proposedReply,
      eventReference: context.eventReference,
      eventSummary: context.eventSummary,
      verifiedFacts: context.verifiedFacts,
      evidenceReference: `betpro-x-reply:${context.eventReference}:${context.targetPostId}`,
      humanReviewApproved: false,
      externalEffectsExecuted: false,
      createdAt: now,
      updatedAt: now
    }
  };
}

export async function publishApprovedReply(packet = {}, env = {}, options = {}) {
  const blockers = [];
  if (text(packet.state).toUpperCase() !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (packet.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
  if (!text(packet.approvedBy)) blockers.push('APPROVER_REQUIRED');
  if (!text(packet.approvalReference)) blockers.push('APPROVAL_REFERENCE_REQUIRED');
  if (!POST_ID.test(text(packet.targetPostId))) blockers.push('X_REPLY_TARGET_POST_ID_REQUIRED');
  if (!text(packet.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if (packet.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');
  if (blockers.length) return { ok: false, blockers: [...new Set(blockers)], externalEffectsExecuted: false };

  return publishApprovedXPost({
    channel: 'X',
    state: 'PENDING_HUMAN_REVIEW',
    content: text(packet.content),
    humanReviewApproved: true,
    approvedBy: text(packet.approvedBy),
    approvalReference: text(packet.approvalReference),
    evidenceReference: text(packet.evidenceReference),
    replyToPostId: text(packet.targetPostId),
    externalEffectsExecuted: false
  }, env, options);
}

export default {
  validateReplyDraft,
  buildReplyReviewPacket,
  publishApprovedReply
};
