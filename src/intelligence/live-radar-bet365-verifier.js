const normalizer = require('./bet365-live-quote-normalizer');
const ranker = require('./live-market-opportunity-ranker');
const lineExpander = require('./live-market-line-expander');

const { normalizeLiveQuotes,normalizeBet365LiveQuotes, verifyBet365LiveCandidate } = normalizer;
const { evaluateMarketOpportunity, rankVerifiedMarketOpportunities } = ranker;
const { expandLiveMarketCandidates } = lineExpander;

function cloneCandidate(candidate = {}) {
  return { ...candidate, evidence: candidate?.evidence && typeof candidate.evidence === 'object' ? { ...candidate.evidence } : {} };
}

function finiteLine(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// Read-only cascade over quotes already normalized this cycle (no fetch): shows exactly which
// filter (bookmaker/market/selection/line/period) empties the match set for a requested candidate,
// so LIVE_MARKET_QUOTES_REQUIRED can be explained by counts instead of guessed at.
function candidateFilterCascade(candidate = {}, allQuotes = []) {
  const market = normalizer.candidateMarket(candidate);
  const selection = normalizer.canonicalSelection(candidate.selection);
  const requestedLine = finiteLine(candidate.line);
  const requestedPeriod = normalizer.canonicalPeriod(candidate.period);
  const afterBookmaker = allQuotes.filter(quote => String(quote.bookmaker).toLowerCase() === 'bet365');
  const afterMarket = afterBookmaker.filter(quote => quote.market === market);
  const afterSelection = afterMarket.filter(quote => quote.selection === selection);
  const afterLine = requestedLine === null ? afterSelection : afterSelection.filter(quote => quote.line === requestedLine);
  const afterPeriod = !requestedPeriod ? afterLine : afterLine.filter(quote => quote.period === requestedPeriod);
  return {
    requested: { market, selection, line: requestedLine, period: requestedPeriod },
    matchesAfterBookmaker: afterBookmaker.length,
    matchesAfterMarket: afterMarket.length,
    matchesAfterSelection: afterSelection.length,
    matchesAfterLine: afterLine.length,
    matchesAfterPeriod: afterPeriod.length,
    verified: afterPeriod.length > 0
  };
}

function verifyRadarCandidates(radar = {}, bet365Payload = {}, nowMs = Date.now()) {
  const sourceCandidates = Array.isArray(radar?.recommendedMarkets) ? radar.recommendedMarkets : [];
  const candidates = expandLiveMarketCandidates(sourceCandidates);
  const prefetchedConsensusQuotes = normalizeLiveQuotes(bet365Payload, nowMs);
  const quotes = normalizeBet365LiveQuotes(bet365Payload, nowMs);
  const prefetchMetadata = bet365Payload?.__betproConsensusPrefetch && typeof bet365Payload.__betproConsensusPrefetch === 'object'
    ? bet365Payload.__betproConsensusPrefetch
    : {};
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

  const evaluatedVerifiedMarkets = verifiedMarkets.map(evaluateMarketOpportunity);
  const rankedVerifiedMarkets = rankVerifiedMarketOpportunities(verifiedMarkets);
  const discardedVerifiedMarkets = evaluatedVerifiedMarkets.filter(item => !item.selectionEligible);
  const bestVerifiedMarket = rankedVerifiedMarkets[0] || null;
  const missingProbabilityCount = discardedVerifiedMarkets.filter(item => item.rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED')).length;
  const selectedLineReady = Boolean(bestVerifiedMarket?.bet365Verified === true && bestVerifiedMarket?.selectionEligible === true);
  const coverage = {
    ...(radar?.marketCoverage || {}),
    sourceSignals: sourceCandidates.length,
    exactCandidates: candidates.length,
    quoted: [...new Set(verifiedMarkets.map(item => `${item.market}:${item.selection}:${item.line ?? 'none'}`))],
    bet365Verified: [...new Set(verifiedMarkets.map(item => `${item.market}:${item.selection}:${item.line ?? 'none'}`))],
    probabilityDefensible: evaluatedVerifiedMarkets.filter(item => item.modelProbability !== null).length,
    completeForPick: selectedLineReady,
    selectedLineReady,
    unquotedAlternatives: pendingMarkets.length,
    blocker: candidates.length === 0
      ? 'LIVE_MARKET_SIGNAL_REQUIRED'
      : selectedLineReady
        ? null
        : pendingMarkets.length && verifiedMarkets.length === 0
          ? 'LIVE_MARKET_QUOTES_REQUIRED'
          : missingProbabilityCount > 0 && !bestVerifiedMarket
            ? 'MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE'
            : !bestVerifiedMarket
              ? 'POSITIVE_EXPECTED_VALUE_REQUIRED'
              : null
  };
  const bet365SignalDiagnostics = {
    recommendedMarketsCount: sourceCandidates.length,
    expandedCandidatesCount: candidates.length,
    totalNormalizedQuotes: prefetchedConsensusQuotes.length,
    totalBet365Quotes: quotes.length,
    rawPayload: normalizer.bet365PayloadDiagnostics(bet365Payload, nowMs),
    candidateFilters: candidates.map(candidate => candidateFilterCascade(candidate, prefetchedConsensusQuotes)),
    finalBlocker: coverage.blocker
  };

  return {
    ...radar,
    bet365SignalDiagnostics,
    sourceRecommendedMarkets: sourceCandidates,
    recommendedMarkets: [...rankedVerifiedMarkets, ...discardedVerifiedMarkets, ...pendingMarkets],
    verifiedMarkets: evaluatedVerifiedMarkets,
    rankedVerifiedMarkets,
    discardedVerifiedMarkets,
    bestVerifiedMarket,
    pendingMarkets,
    prefetchedConsensusQuotes,
    prefetchedConsensusComplete: prefetchMetadata.complete === true,
    prefetchedConsensusMode: prefetchMetadata.mode || null,
    marketCoverage: coverage,
    marketIntelligence: {
      strategy: 'HIGHEST_POSITIVE_EXPECTED_VALUE_ACROSS_EXACT_VERIFIED_LIVE_LINES',
      sourceSignals: sourceCandidates.length,
      candidatesConsidered: candidates.length,
      bet365VerifiedCandidates: verifiedMarkets.length,
      probabilityDefensibleCandidates: evaluatedVerifiedMarkets.filter(item => item.modelProbability !== null).length,
      missingProbabilityCandidates: missingProbabilityCount,
      eligibleCandidates: rankedVerifiedMarkets.length,
      discardedCandidates: discardedVerifiedMarkets.length + pendingMarkets.length,
      familiesConsidered: [...new Set(candidates.map(item => ranker.MARKET_FAMILIES[item.market] || 'other'))],
      exactLinesConsidered: [...new Set(candidates.filter(item => item.line !== null && item.line !== undefined).map(item => `${item.market}:${item.line}`))],
      selectedMarket: bestVerifiedMarket?.market || null,
      selectedFamily: bestVerifiedMarket?.marketFamily || null,
      selectedLine: bestVerifiedMarket?.line ?? null,
      selectedScore: bestVerifiedMarket?.opportunityScore ?? null,
      selectedExpectedValue: bestVerifiedMarket?.expectedValue ?? null,
      selectedEdge: bestVerifiedMarket?.edge ?? null,
      selectedModelProbability: bestVerifiedMarket?.modelProbability ?? null,
      selectedImpliedProbability: bestVerifiedMarket?.impliedProbability ?? null,
      unquotedAlternatives: pendingMarkets.length,
      selectedLineReady,
      consensusPrefetched:prefetchedConsensusQuotes.length>0,
      consensusPrefetchComplete:prefetchMetadata.complete===true,
      consensusBookmakers:[...new Set(prefetchedConsensusQuotes.map(quote=>quote.bookmaker))],
      noResultMarketPreference: true,
      humanReviewRequired: true
    },
    bet365Verification: {
      bookmaker: 'Bet365',
      quotesReceived: quotes.length,
      sourceSignalsReceived: sourceCandidates.length,
      candidatesReceived: candidates.length,
      verified: verifiedMarkets.length,
      pending: pendingMarkets.length,
      allVerified: pendingMarkets.length === 0,
      selectedLineVerified: selectedLineReady,
      humanReviewRequired: true
    }
  };
}

module.exports = { verifyRadarCandidates, candidateFilterCascade };
