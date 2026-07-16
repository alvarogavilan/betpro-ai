const SAFE = Object.freeze({
  advisoryOnly: true,
  canApprovePick: false,
  canPublish: false,
  canBet: false,
  humanReviewRequired: true
});

function text(value) {
  return String(value ?? '').trim();
}

export function buildMediaCommitteeAdvisory(input = {}) {
  const brief = input.mediaBrief || {};
  const explanation = text(input.committeeExplanation);
  const blockers = [];

  if (!brief || brief.ok !== true) blockers.push('MEDIA_BRIEF_REQUIRED');
  if (brief?.safety?.canApprovePick !== false) blockers.push('MEDIA_INDEPENDENCE_VIOLATION');
  if (brief?.safety?.humanReviewRequired !== true) blockers.push('HUMAN_REVIEW_INVARIANT_REQUIRED');

  const highImpact = Array.isArray(brief?.highImpact) ? brief.highImpact : [];
  const requiresExplanation = brief?.requiresCommitteeExplanation === true || highImpact.length > 0;

  if (requiresExplanation && explanation.length < 40) {
    blockers.push('HIGH_IMPACT_MEDIA_EXPLANATION_REQUIRED');
  }

  return {
    ok: blockers.length === 0,
    fixtureId: text(input.fixtureId || brief?.fixtureId),
    requiresExplanation,
    highImpactCount: highImpact.length,
    committeeExplanation: explanation || null,
    factsCount: Array.isArray(brief?.facts) ? brief.facts.length : 0,
    reportsCount: Array.isArray(brief?.reports) ? brief.reports.length : 0,
    blockers,
    decisionEffect: {
      mayApprove: false,
      mayPublish: false,
      mayBet: false,
      mayRequireReassessment: requiresExplanation
    },
    safety: SAFE
  };
}

export default { buildMediaCommitteeAdvisory };
