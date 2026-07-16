function text(value) {
  return String(value ?? '').trim();
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function selectXDraftsForHumanReview(drafts = [], limit = 3, now = new Date().toISOString()) {
  const selected = [];
  const blocked = [];

  for (const draft of drafts) {
    const content = text(draft?.content);
    const sourcePackId = text(draft?.sourcePackId);
    const campaignObjective = text(draft?.campaignObjective).toUpperCase();
    const evidenceStrength = Math.max(0, Math.min(1, number(draft?.evidenceStrength)));
    const blockers = [];

    if (!content) blockers.push('CONTENT_REQUIRED');
    if (content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
    if (!sourcePackId) blockers.push('SOURCE_PACK_REQUIRED');
    if (!campaignObjective) blockers.push('CAMPAIGN_OBJECTIVE_REQUIRED');
    if (evidenceStrength < 0.5) blockers.push('EVIDENCE_STRENGTH_TOO_LOW');
    if (draft?.publish === true || draft?.autoPublish === true) blockers.push('X_AUTOMATIC_PUBLISHING_DISABLED');

    const normalized = {
      id: text(draft?.id) || `X-DRAFT-${selected.length + blocked.length + 1}`,
      content,
      sourcePackId,
      campaignObjective,
      evidenceStrength,
      score: evidenceStrength * 100 + Math.min(20, content.length / 14),
      state: blockers.length ? 'BLOCKED' : 'PENDING_HUMAN_REVIEW',
      humanReviewRequired: true,
      humanReviewApproved: false,
      externalEffectsExecuted: false,
      createdAt: now,
      blockers
    };

    if (blockers.length) blocked.push(normalized);
    else selected.push(normalized);
  }

  selected.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const bounded = selected.slice(0, Math.max(1, Number(limit) || 3));

  return {
    ok: bounded.length > 0,
    state: bounded.length ? 'X_DRAFTS_READY_FOR_HUMAN_REVIEW' : 'NO_ELIGIBLE_X_DRAFTS',
    selected: bounded,
    blocked,
    safety: {
      xAutomaticPublishing: false,
      humanReviewRequired: true,
      externalEffectsAllowed: false
    }
  };
}

export default { selectXDraftsForHumanReview };
