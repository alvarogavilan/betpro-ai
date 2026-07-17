function text(value) {
  return String(value ?? '').trim();
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function intelligenceDiagnostic(diagnostic = {}) {
  const evidence = object(diagnostic.intelligenceEvidence);
  const errors = list(evidence.errors).map((entry) => {
    const row = object(entry);
    return {
      eventId: text(row.eventId) || null,
      error: text(row.error || entry) || null,
      diagnostics: row.diagnostics || null
    };
  });
  const requested = evidence.requested === true;
  const joined = Number(evidence.joined || 0);
  const failed = Number(evidence.failed || 0);
  const blocked = requested && joined === 0 && failed > 0;
  return {
    requested,
    joined,
    failed,
    uniqueFixtures: Number(evidence.uniqueFixtures || 0),
    blocked,
    nearestError: errors.find((entry) => entry.error)?.error || null,
    errors: errors.slice(0, 5)
  };
}

export function buildFirstPickReviewSummary({ coverage = {}, diagnostic = {}, record = null } = {}) {
  const counts = object(coverage.counts);
  const blockerCounts = object(coverage.blockerCounts);
  const proposal = object(record?.proposal || record);
  const candidate = object(proposal.candidate);
  const committee = object(proposal.committee);
  const intelligence = intelligenceDiagnostic(diagnostic);
  const explicitBlockers = list(diagnostic.blockers);
  const blockers = explicitBlockers.length
    ? explicitBlockers
    : intelligence.blocked
      ? ['INTELLIGENCE_EVIDENCE_JOIN_REQUIRED']
      : Object.keys(blockerCounts);
  const reviewable = text(proposal.status).toUpperCase() === 'PENDING_HUMAN_REVIEW'
    && candidate.bet365Verified === true
    && committee.approved === true
    && record?.humanReviewApproved !== true;

  return {
    ok: true,
    state: reviewable ? 'FIRST_PICK_AWAITING_HUMAN_REVIEW' : 'FIRST_PICK_NOT_READY',
    stage: text(diagnostic.stage) || null,
    nearestBlocker: reviewable ? null : blockers[0] || null,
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
    intelligenceEvidence: intelligence,
    bet365Reference: diagnostic.bet365Reference || null,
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
    blockers,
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