const normalizer = require('./bet365-live-quote-normalizer');

const { normalizeBet365LiveQuotes, verifyBet365LiveCandidate } = normalizer;

function cloneCandidate(candidate = {}) {
  return { ...candidate, evidence: candidate?.evidence && typeof candidate.evidence === 'object' ? { ...candidate.evidence } : {} };
}

function verifyRadarCandidates(radar = {}, bet365Payload = {}, nowMs = Date.now()) {
  const candidates = Array.isArray(radar?.recommendedMarkets) ? radar.recommendedMarkets : [];
  const quotes = normalizeBet365LiveQuotes(bet365Payload, nowMs);
  const verifiedMarkets = [];
  const pendingMarkets = [];

  for (const candidate of candidates) {
    const result = verifyBet365LiveCandidate(candidate, quotes);
    const enriched = {
      ...cloneCandidate(candidate),
      status: result.status,
      bet365Verified: result.verified,
      bet365Quote: result.quote,
      humanReviewRequired: true
    };
    if (result.verified) verifiedMarkets.push(enriched);
    else pendingMarkets.push(enriched);
  }

  const coverage = {
    ...(radar?.marketCoverage || {}),
    quoted: [...new Set(verifiedMarkets.map(item => item.market))],
    bet365Verified: [...new Set(verifiedMarkets.map(item => item.market))],
    completeForPick: candidates.length > 0 && pendingMarkets.length === 0,
    blocker: candidates.length === 0
      ? 'LIVE_MARKET_SIGNAL_REQUIRED'
      : pendingMarkets.length
        ? 'LIVE_MARKET_QUOTES_REQUIRED'
        : null
  };

  return {
    ...radar,
    recommendedMarkets: [...verifiedMarkets, ...pendingMarkets],
    verifiedMarkets,
    pendingMarkets,
    marketCoverage: coverage,
    bet365Verification: {
      bookmaker: 'Bet365',
      quotesReceived: quotes.length,
      candidatesReceived: candidates.length,
      verified: verifiedMarkets.length,
      pending: pendingMarkets.length,
      allVerified: coverage.completeForPick,
      humanReviewRequired: true
    }
  };
}

module.exports = { verifyRadarCandidates };
