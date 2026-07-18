import { selectBestPrematchMarket } from '../src/markets/prematch-multimarket-selector.js';

function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}
function array(value){return Array.isArray(value)?value:[];}
function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}

function sourceCandidates(readiness={}){
  for(const value of [
    readiness.prematchMarketCandidates,
    readiness.marketCandidates,
    readiness.verifiedMarketCandidates,
    readiness.rankedMarketCandidates,
    readiness?.normalization?.marketCandidates,
    readiness?.normalization?.consensus?.marketCandidates,
    readiness?.metrics?.marketCandidates,
    readiness?.bestPick?.marketCandidates,
    readiness?.bestPick?.marketIntelligence?.candidates
  ]) if(Array.isArray(value)&&value.length)return value;
  return [];
}

function candidateEvidence(entry={},pick={}){
  const dossier=object(entry.dossier)||object(pick.dossier)||object(entry.source?.matchDossier)||object(pick.source?.matchDossier)||{};
  const evidence=object(entry.evidence)||object(dossier.evidence)||object(pick.evidence)||{};
  return {
    historical:evidence.historical??entry.historicalContext??pick.historicalContext??null,
    sporting:evidence.sporting??entry.sportingAnalysis??pick.sportingAnalysis??null,
    market:evidence.market??entry.marketAnalysis??pick.marketAnalysis??null,
    marketSpecific:evidence.marketSpecific??entry.marketSpecificEvidence??entry.specificEvidence??null,
    statistical:evidence.statistical??entry.statisticalEvidence??pick.statisticalEvidence??null,
    player:evidence.player??entry.playerEvidence??pick.playerEvidence??null
  };
}

function normalizeCandidate(entry={},fallbackPick={},now){
  const pick=object(entry.pick)||object(entry.bestPick)||entry;
  const fixture=object(pick.fixture)||object(fallbackPick.fixture)||{};
  const market=object(pick.market)||{};
  const odds=object(pick.odds)||{};
  const evidence=candidateEvidence(pick,fallbackPick);
  const committee=object(pick.committee)||object(fallbackPick.committee)||{};
  const bookmaker=text(pick.bookmaker||odds.referenceBookmaker||odds.bookmaker);
  return {
    ...pick,
    marketFamily:text(pick.marketFamily||market.family||market.name||pick.market),
    market:text(market.name||pick.market),
    selection:text(pick.selection||market.selection||pick.pick),
    line:pick.line??market.line,
    bet365Odds:finite(pick.bet365Odds??pick.odds??odds.referenceBookmakerOdd??odds.price),
    modelProbability:finite(pick.modelProbability??pick.probability??pick.estimatedProbability??pick.marketProbability),
    kickoffAt:text(pick.kickoffAt||pick.kickoff||fixture.kickoff||fixture.startsAt||fallbackPick.kickoff),
    observedAt:text(pick.observedAt||now),
    live:false,
    bet365Verified:pick.bet365Verified===true||(bookmaker.toLowerCase()==='bet365'&&odds.referenceBookmakerVerified===true),
    committeeApproved:pick.committeeApproved===true||committee.approved===true,
    committee,
    vetoes:array(pick.vetoes).length?array(pick.vetoes):array(committee.vetoes),
    evidence,
    evidenceQuality:finite(pick.evidenceQuality??pick.sampleQuality??pick.confidence)/((finite(pick.evidenceQuality??pick.sampleQuality??pick.confidence)??0)>1?100:1),
    marketStability:finite(pick.marketStability??pick.marketFreshness??pick.quoteFreshnessScore)??0.5,
    riskPenalty:finite(pick.riskPenalty)??0,
    __sourcePick:pick
  };
}

function selectedResult(result,fallbackPick,usedMultimarket){
  const source=result.selected.__sourcePick||result.selected;
  return {
    pick:{
      ...(fallbackPick||{}),
      ...source,
      market:source.market??result.selected.marketFamily,
      selection:source.selection??result.selected.selection,
      line:source.line??result.selected.line,
      modelProbability:result.selected.modelProbability,
      edge:result.selected.edge,
      expectedValue:result.selected.expectedValue,
      marketIntelligence:{
        ...(object(source.marketIntelligence)||{}),
        strategy:'PREMATCH_MULTIMARKET_EXPECTED_VALUE_RANKING',
        selectedMarket:result.selected.marketFamily,
        selectedLine:result.selected.line??null,
        selectedEdge:result.selected.edge,
        selectedExpectedValue:result.selected.expectedValue,
        evaluatedCount:result.evaluatedCount,
        eligibleCount:result.eligibleCount,
        marketFamiliesCompared:result.marketFamiliesCompared,
        discardedMarkets:result.discarded
      },
      discardedMarkets:result.discarded
    },
    selection:result,
    usedMultimarket
  };
}

function canonicalBlockers(result={}){
  const blockers=[...array(result.blockers)];
  for(const rejected of array(result.rejected)) blockers.push(...array(rejected.rejectionReasons));
  const unique=[...new Set(blockers.filter(Boolean))];
  return unique.length?unique:['NO_POSITIVE_VERIFIED_PREMATCH_MARKET'];
}

export function selectWatcherPrematchPick(readiness={},now=new Date().toISOString()){
  const fallbackPick=object(readiness.bestPick);
  const candidates=sourceCandidates(readiness).map(entry=>normalizeCandidate(entry,fallbackPick||{},now));
  if(candidates.length){
    const result=selectBestPrematchMarket(candidates,{observedAt:now});
    if(result.ok)return selectedResult(result,fallbackPick,true);
    return {pick:null,selection:result,usedMultimarket:true,blockers:canonicalBlockers(result)};
  }
  if(fallbackPick){
    const result=selectBestPrematchMarket([normalizeCandidate(fallbackPick,fallbackPick,now)],{observedAt:now});
    if(result.ok)return selectedResult(result,fallbackPick,false);
    return {pick:null,selection:result,usedMultimarket:false,blockers:canonicalBlockers(result)};
  }
  return {pick:null,selection:null,usedMultimarket:false,blockers:['NO_BEST_PICK']};
}

export default {selectWatcherPrematchPick};