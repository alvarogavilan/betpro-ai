function text(value) {
  return String(value ?? '').trim();
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function buildFirstPickReviewSummary({ coverage = {}, diagnostic = {}, record = null } = {}) {
  const counts = object(coverage.counts);
  const blockerCounts = object(coverage.blockerCounts);
  const proposal = object(record?.proposal || record);
  const candidate = object(proposal.candidate);
  const committee = object(proposal.committee);
  const blockers = Array.isArray(diagnostic.blockers) ? diagnostic.blockers : [];
  const reviewable = text(proposal.status).toUpperCase() === 'PENDING_HUMAN_REVIEW'
    && candidate.bet365Verified === true
    && committee.approved === true
    && record?.humanReviewApproved !== true;

  return {
    ok: true,
    state: reviewable ? 'FIRST_PICK_AWAITING_HUMAN_REVIEW' : 'FIRST_PICK_NOT_READY',
    coverage: {
      providerReturned: Number(counts.providerReturned || 0),
      totalKnownToday: counts.totalKnownToday ?? null,
      completeMarketCoverage: coverage?.coverage?.completeMarketCoverage === true,
      competitions: Number(counts.competitions || 0),
      markets: Number(counts.markets || 0),
      within24Hours: Number(counts.within24Hours || 0),
      bet365Verified: Number(counts.bet365Verified || 0),
      committeeApproved: Number(counts.committeeApproved || 0),
      pendingHumanReview: Number(counts.pendingHumanReview || 0)
    },
    candidate: reviewable ? {
      homeTeam: text(candidate.homeTeam),
      awayTeam: text(candidate.awayTeam),
      market: text(candidate.market),
      selection: text(candidate.selection),
      odds: candidate.odds ?? null,
      bet365Verified: true,
      sportsThesis: text(proposal.sportsThesis),
      committeeApproved: true,
      humanReviewApproved: false
    } : null,
    blockers: blockers.length ? blockers : Object.keys(blockerCounts),
    safety: {
      dryRun: true,
      humanReviewRequired: true,
      xAutomaticPublishing: false,
      telegramAutomaticSending: false,
      automaticBetting: false,
      externalEffectsExecuted: false
    }
  };
}

export default { buildFirstPickReviewSummary };
