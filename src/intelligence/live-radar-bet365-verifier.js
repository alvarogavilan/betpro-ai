const normalizer = require('./bet365-live-quote-normalizer');
const ranker = require('./live-market-opportunity-ranker');
const lineExpander = require('./live-market-line-expander');

const { normalizeLiveQuotes,normalizeBet365LiveQuotes, verifyBet365LiveCandidate } = normalizer;
const { evaluateMarketOpportunity, rankVerifiedMarketOpportunities } = ranker;

function cloneCandidate(candidate = {}) {
  return { ...candidate, evidence: candidate?.evidence && typeof candidate.evidence === 'object' ? { ...candidate.evidence } : {} };
}
function finiteLine(value) { if(value===null||value===undefined||value==='')return null; const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function uniqueLines(values=[]){ return [...new Set(values.filter(value=>Number.isFinite(value)))].sort((a,b)=>a-b); }

// A LIVE line-bearing market must be driven by what Bet365 actually quotes now. The old path
// synthesized "the next half-line" from the score and then tried to find it in the provider
// payload. A malformed/over-broad normalized row could therefore make a non-existent 2.5 line
// look verified. We now enumerate only exact Bet365 lines present in the fresh payload, then price
// those exact lines with BetPro's independent model.
function quoteDrivenCandidates(sourceCandidates=[],bet365Quotes=[]){
  const output=[];
  for(const source of Array.isArray(sourceCandidates)?sourceCandidates:[]){
    const market=normalizer.candidateMarket(source);
    const requestedLine=finiteLine(source?.line);
    if(!normalizer.LINE_REQUIRED_MARKETS.has(market)||requestedLine!==null){
      output.push(...lineExpander.expandCandidate(source));
      continue;
    }
    const selection=normalizer.canonicalSelection(source?.selection);
    const period=normalizer.candidatePeriod(source);
    const lines=uniqueLines((Array.isArray(bet365Quotes)?bet365Quotes:[])
      .filter(quote=>quote.market===market&&quote.selection===selection&&(!period||quote.period===period))
      .map(quote=>finiteLine(quote.line)));
    for(const line of lines){
      const probability=lineExpander.probabilityForLine(source,line);
      const candidate={...cloneCandidate(source),line,period:period||source?.period||'live',lineGeneration:'BET365_EXACT_QUOTED_LINE'};
      delete candidate.lineProbabilities;
      if(probability!==null){
        candidate.modelProbability=probability;
        candidate.probabilitySource='BET365_EXACT_LINE_INDEPENDENT_MODEL';
        delete candidate.probabilityBlocker;
      }else{
        delete candidate.modelProbability;
        candidate.probabilityBlocker='MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE';
      }
      output.push(candidate);
    }
  }
  return output;
}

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
  return { requested:{market,selection,line:requestedLine,period:requestedPeriod},matchesAfterBookmaker:afterBookmaker.length,matchesAfterMarket:afterMarket.length,matchesAfterSelection:afterSelection.length,matchesAfterLine:afterLine.length,matchesAfterPeriod:afterPeriod.length,verified:afterPeriod.length>0 };
}

function verifyRadarCandidates(radar = {}, bet365Payload = {}, nowMs = Date.now()) {
  const sourceCandidates = Array.isArray(radar?.recommendedMarkets) ? radar.recommendedMarkets : [];
  const prefetchedConsensusQuotes = normalizeLiveQuotes(bet365Payload, nowMs);
  const quotes = normalizeBet365LiveQuotes(bet365Payload, nowMs);
  const candidates = quoteDrivenCandidates(sourceCandidates,quotes);
  const prefetchMetadata = bet365Payload?.__betproConsensusPrefetch && typeof bet365Payload.__betproConsensusPrefetch === 'object' ? bet365Payload.__betproConsensusPrefetch : {};
  const verifiedMarkets = [],pendingMarkets = [];

  for (const candidate of candidates) {
    const result = verifyBet365LiveCandidate(candidate, quotes);
    const enriched = { ...cloneCandidate(candidate),status:result.status,bet365Verified:result.verified,bet365Quote:result.quote,humanReviewRequired:true };
    if (result.verified) verifiedMarkets.push(enriched); else pendingMarkets.push(enriched);
  }

  const evaluatedVerifiedMarkets = verifiedMarkets.map(evaluateMarketOpportunity);
  const rankedVerifiedMarkets = rankVerifiedMarketOpportunities(verifiedMarkets);
  const discardedVerifiedMarkets = evaluatedVerifiedMarkets.filter(item => !item.selectionEligible);
  const bestVerifiedMarket = rankedVerifiedMarkets[0] || null;
  const missingProbabilityCount = discardedVerifiedMarkets.filter(item => item.rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED')).length;
  const selectedLineReady = Boolean(bestVerifiedMarket?.bet365Verified === true && bestVerifiedMarket?.selectionEligible === true);
  const coverage = {
    ...(radar?.marketCoverage || {}),sourceSignals:sourceCandidates.length,exactCandidates:candidates.length,
    quoted:[...new Set(verifiedMarkets.map(item=>`${item.market}:${item.selection}:${item.line ?? 'none'}`))],
    bet365Verified:[...new Set(verifiedMarkets.map(item=>`${item.market}:${item.selection}:${item.line ?? 'none'}`))],
    probabilityDefensible:evaluatedVerifiedMarkets.filter(item=>item.modelProbability!==null).length,completeForPick:selectedLineReady,selectedLineReady,unquotedAlternatives:pendingMarkets.length,
    blocker:sourceCandidates.length===0?'LIVE_MARKET_SIGNAL_REQUIRED':candidates.length===0?'BET365_LIVE_EXACT_LINE_NOT_QUOTED':selectedLineReady?null:pendingMarkets.length&&verifiedMarkets.length===0?'LIVE_MARKET_QUOTES_REQUIRED':missingProbabilityCount>0&&!bestVerifiedMarket?'MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE':!bestVerifiedMarket?'POSITIVE_EXPECTED_VALUE_REQUIRED':null
  };
  const bet365SignalDiagnostics = {
    recommendedMarketsCount:sourceCandidates.length,expandedCandidatesCount:candidates.length,totalNormalizedQuotes:prefetchedConsensusQuotes.length,totalBet365Quotes:quotes.length,
    rawPayload:normalizer.bet365PayloadDiagnostics(bet365Payload,nowMs),candidateFilters:candidates.map(candidate=>candidateFilterCascade(candidate,prefetchedConsensusQuotes)),finalBlocker:coverage.blocker
  };

  return {
    ...radar,bet365SignalDiagnostics,sourceRecommendedMarkets:sourceCandidates,recommendedMarkets:[...rankedVerifiedMarkets,...discardedVerifiedMarkets,...pendingMarkets],verifiedMarkets:evaluatedVerifiedMarkets,rankedVerifiedMarkets,discardedVerifiedMarkets,bestVerifiedMarket,pendingMarkets,prefetchedConsensusQuotes,prefetchedConsensusComplete:prefetchMetadata.complete===true,prefetchedConsensusMode:prefetchMetadata.mode||null,marketCoverage:coverage,
    marketIntelligence:{strategy:'BET365_EXACT_QUOTED_LINES_THEN_HIGHEST_POSITIVE_EXPECTED_VALUE',sourceSignals:sourceCandidates.length,candidatesConsidered:candidates.length,bet365VerifiedCandidates:verifiedMarkets.length,probabilityDefensibleCandidates:evaluatedVerifiedMarkets.filter(item=>item.modelProbability!==null).length,missingProbabilityCandidates:missingProbabilityCount,eligibleCandidates:rankedVerifiedMarkets.length,discardedCandidates:discardedVerifiedMarkets.length+pendingMarkets.length,familiesConsidered:[...new Set(candidates.map(item=>ranker.MARKET_FAMILIES[item.market]||'other'))],exactLinesConsidered:[...new Set(candidates.filter(item=>item.line!==null&&item.line!==undefined).map(item=>`${item.market}:${item.line}`))],selectedMarket:bestVerifiedMarket?.market||null,selectedFamily:bestVerifiedMarket?.marketFamily||null,selectedLine:bestVerifiedMarket?.line??null,selectedScore:bestVerifiedMarket?.opportunityScore??null,selectedExpectedValue:bestVerifiedMarket?.expectedValue??null,selectedEdge:bestVerifiedMarket?.edge??null,selectedModelProbability:bestVerifiedMarket?.modelProbability??null,selectedImpliedProbability:bestVerifiedMarket?.impliedProbability??null,unquotedAlternatives:pendingMarkets.length,selectedLineReady,consensusPrefetched:prefetchedConsensusQuotes.length>0,consensusPrefetchComplete:prefetchMetadata.complete===true,consensusBookmakers:[...new Set(prefetchedConsensusQuotes.map(quote=>quote.bookmaker))],noResultMarketPreference:true,humanReviewRequired:true},
    bet365Verification:{bookmaker:'Bet365',quotesReceived:quotes.length,sourceSignalsReceived:sourceCandidates.length,candidatesReceived:candidates.length,verified:verifiedMarkets.length,pending:pendingMarkets.length,allVerified:pendingMarkets.length===0,selectedLineVerified:selectedLineReady,humanReviewRequired:true}
  };
}

module.exports = { verifyRadarCandidates, candidateFilterCascade, quoteDrivenCandidates };
