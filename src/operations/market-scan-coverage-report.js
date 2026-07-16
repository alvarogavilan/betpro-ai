function text(value) {
  return String(value ?? '').trim();
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function buildMarketScanCoverageReport(input = {}) {
  const events = Array.isArray(input.events) ? input.events : [];
  const competitions = new Set();
  const markets = new Set();
  const blockers = new Map();
  let within24Hours = 0;
  let bet365Verified = 0;
  let committeeApproved = 0;
  let pendingHumanReview = 0;

  for (const event of events) {
    const competition = text(event?.competition);
    if (competition) competitions.add(competition);
    for (const market of Array.isArray(event?.markets) ? event.markets : []) {
      const normalized = text(market);
      if (normalized) markets.add(normalized);
    }
    if (event?.within24Hours === true) within24Hours += 1;
    if (event?.bet365Verified === true) bet365Verified += 1;
    if (event?.committeeApproved === true) committeeApproved += 1;
    if (text(event?.state).toUpperCase() === 'PENDING_HUMAN_REVIEW') pendingHumanReview += 1;
    for (const blocker of Array.isArray(event?.blockers) ? event.blockers : []) {
      const key = text(blocker).toUpperCase();
      if (key) blockers.set(key, (blockers.get(key) || 0) + 1);
    }
  }

  const providerReturned = number(input.providerReturned ?? events.length);
  const totalKnownToday = number(input.totalKnownToday);
  const coverageKnown = totalKnownToday > 0;
  const completeMarketCoverage = coverageKnown && providerReturned >= totalKnownToday;

  return {
    ok: true,
    state: pendingHumanReview > 0 ? 'MARKET_SCAN_HAS_REVIEWABLE_CANDIDATE' : 'MARKET_SCAN_NO_REVIEWABLE_CANDIDATE',
    scannedAt: input.scannedAt || new Date().toISOString(),
    source: text(input.source) || 'UNKNOWN',
    counts: {
      providerReturned,
      totalKnownToday: coverageKnown ? totalKnownToday : null,
      competitions: competitions.size,
      markets: markets.size,
      within24Hours,
      bet365Verified,
      committeeApproved,
      pendingHumanReview
    },
    coverage: {
      coverageKnown,
      completeMarketCoverage,
      claimAllowed: completeMarketCoverage,
      note: completeMarketCoverage
        ? 'Provider coverage matches or exceeds the known market inventory.'
        : 'Do not claim the complete market was analysed without an independent total inventory.'
    },
    blockerCounts: Object.fromEntries([...blockers.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    safety: {
      dryRun: true,
      humanReviewRequired: true,
      externalEffectsAllowed: false,
      telegramAutomaticSending: false,
      xAutomaticPublishing: false,
      automaticBetting: false
    }
  };
}

export default { buildMarketScanCoverageReport };
