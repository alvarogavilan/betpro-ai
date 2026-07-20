const SUPPORTED_FAMILIES=Object.freeze(new Set([
  'match_winner','h2h','draw_no_bet','double_chance','asian_handicap','spreads',
  'totals','over_under','btts','both_teams_to_score','team_totals','corners',
  'cards','shots','player_props'
]));
const LINE_REQUIRED=new Set(['totals','over_under','team_totals','asian_handicap','spreads','corners','cards','shots','player_props']);
const STATISTICAL_REQUIRED=new Set(['team_totals','corners','cards','shots']);
const DEFAULT_MIN_RECENT_MATCHES_PER_TEAM=8;
const DEFAULT_MIN_TOTAL_HISTORICAL_SAMPLE=20;
const DEFAULT_MIN_EDGE=0.03;
const DEFAULT_MIN_EXPECTED_VALUE=0.05;
const DEFAULT_MIN_MARKET_FAMILIES_COMPARED=3;

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function boundedProbability(value){const parsed=finite(value);if(parsed===null)return null;const normalized=parsed>1?parsed/100:parsed;return normalized>=0&&normalized<=1?normalized:null;}
function canonicalFamily(value){return text(value).toLowerCase().replaceAll('-','_').replaceAll(' ','_');}
function evidenceFor(candidate){return candidate?.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function committeeApproved(candidate){return candidate.committeeApproved===true||candidate?.committee?.approved===true;}
function activeVetoes(candidate){return list(candidate.vetoes).length?list(candidate.vetoes):list(candidate?.committee?.vetoes);}
function historicalSample(evidence={}){
  const historical=evidence?.historical&&typeof evidence.historical==='object'?evidence.historical:{};
  const recent=historical.recentSample&&typeof historical.recentSample==='object'?historical.recentSample:{};
  const home=finite(recent.homeMatches??historical.homeMatches);
  const away=finite(recent.awayMatches??historical.awayMatches);
  const total=finite(historical.sampleSize??historical.totalMatches??((home!==null&&away!==null)?home+away:null));
  const h2h=finite(historical?.headToHead?.matches??historical.h2hMatches);
  return {home,away,total,h2h,provided:Object.keys(historical).length>0};
}
function pushProbability(candidate={},family=''){
  if(family!=='draw_no_bet')return 0;
  return boundedProbability(candidate.pushProbability??candidate.pushProbabilityPct??candidate?.settlement?.pushProbability??candidate?.source?.opportunity?.pushProbabilityPct);
}
function explicitRiskPenalty(candidate={}){
  return boundedProbability(candidate.riskPenalty??candidate.risk??candidate?.intelligence?.riskPct??candidate?.source?.opportunity?.risk);
}

export function validatePrematchMarketCandidate(candidate={},options={}){
  const blockers=[];
  const family=canonicalFamily(candidate.marketFamily||candidate.market);
  const odds=finite(candidate.bet365Odds??candidate.odds);
  const modelProbability=boundedProbability(candidate.modelProbability);
  const impliedProbability=odds&&odds>1?1/odds:null;
  const evidence=evidenceFor(candidate);
  const sample=historicalSample(evidence);
  const kickoffAt=Date.parse(candidate.kickoffAt||candidate.kickoff||options.kickoffAt||'');
  const observedAt=Date.parse(candidate.observedAt||options.observedAt||new Date().toISOString());
  const hoursToKickoff=Number.isFinite(kickoffAt)&&Number.isFinite(observedAt)?(kickoffAt-observedAt)/3600000:null;
  const minRecent=finite(options.minRecentMatchesPerTeam)??DEFAULT_MIN_RECENT_MATCHES_PER_TEAM;
  const minHistorical=finite(options.minTotalHistoricalSample)??DEFAULT_MIN_TOTAL_HISTORICAL_SAMPLE;
  const push=pushProbability(candidate,family);

  if(!SUPPORTED_FAMILIES.has(family))blockers.push('UNSUPPORTED_MARKET_FAMILY');
  if(candidate.live===true)blockers.push('PREMATCH_ONLY');
  if(candidate.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(odds===null||odds<=1)blockers.push('VALID_BET365_ODDS_REQUIRED');
  if(modelProbability===null||modelProbability<=0||modelProbability>=1)blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(family==='draw_no_bet'&&(push===null||push<=0||push>=1))blockers.push('PUSH_PROBABILITY_REQUIRED');
  if(!text(candidate.selection))blockers.push('SELECTION_REQUIRED');
  if(LINE_REQUIRED.has(family)&&(candidate.line===undefined||candidate.line===null||text(candidate.line)===''))blockers.push('EXACT_LINE_REQUIRED');
  if(!evidence.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!evidence.market)blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(!evidence.marketSpecific)blockers.push('MARKET_SPECIFIC_EVIDENCE_REQUIRED');
  if(sample.provided){
    if(sample.home!==null&&sample.home<minRecent)blockers.push('HOME_RECENT_SAMPLE_TOO_SMALL');
    if(sample.away!==null&&sample.away<minRecent)blockers.push('AWAY_RECENT_SAMPLE_TOO_SMALL');
    if(sample.total!==null&&sample.total<minHistorical)blockers.push('HISTORICAL_SAMPLE_TOO_SMALL');
    if(sample.home===null&&sample.away===null&&sample.total===null)blockers.push('QUANTIFIED_HISTORICAL_SAMPLE_REQUIRED');
  }
  if(STATISTICAL_REQUIRED.has(family)&&!evidence.statistical)blockers.push('STATISTICAL_EVIDENCE_REQUIRED');
  if(family==='player_props'&&!evidence.player)blockers.push('PLAYER_SPECIFIC_EVIDENCE_REQUIRED');
  if(!committeeApproved(candidate))blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(activeVetoes(candidate).length)blockers.push('ACTIVE_COMMITTEE_VETO');
  if(hoursToKickoff===null||hoursToKickoff<=0||hoursToKickoff>24)blockers.push('PREMATCH_WINDOW_24H_REQUIRED');

  const settledPush=push??0;
  const winProbability=modelProbability===null?null:modelProbability*(1-settledPush);
  const lossProbability=winProbability===null?null:Math.max(0,1-winProbability-settledPush);
  const edge=modelProbability!==null&&impliedProbability!==null?modelProbability-impliedProbability:null;
  const expectedValue=winProbability!==null&&odds!==null?(winProbability*odds)+settledPush-1:null;
  return {ok:blockers.length===0,blockers,family,odds,modelProbability,impliedProbability,winProbability,pushProbability:settledPush,lossProbability,edge,expectedValue,hoursToKickoff,historicalSample:sample};
}

export function scorePrematchMarketCandidate(candidate={},validated=null){
  const result=validated||validatePrematchMarketCandidate(candidate);
  if(result.modelProbability===null||result.odds===null||result.expectedValue===null||result.edge===null)return null;
  const evidenceQuality=Math.max(0,Math.min(1,finite(candidate.evidenceQuality??candidate.sampleQuality)??0.5));
  const marketStability=Math.max(0,Math.min(1,finite(candidate.marketStability??candidate.marketFreshness)??0.5));
  const structuralRisk=Math.max(0,Math.min(1,result.lossProbability??(1-result.modelProbability)));
  const riskPenalty=Math.max(structuralRisk,explicitRiskPenalty(candidate)??0);
  const score=(result.expectedValue*0.45)+(result.edge*0.25)+(evidenceQuality*0.2)+(marketStability*0.1)-(riskPenalty*0.15);
  return {
    score:Number(score.toFixed(6)),
    edge:Number(result.edge.toFixed(6)),
    expectedValue:Number(result.expectedValue.toFixed(6)),
    impliedProbability:Number(result.impliedProbability.toFixed(6)),
    modelProbability:Number(result.modelProbability.toFixed(6)),
    winProbability:Number(result.winProbability.toFixed(6)),
    pushProbability:Number(result.pushProbability.toFixed(6)),
    lossProbability:Number(result.lossProbability.toFixed(6)),
    riskPenalty:Number(riskPenalty.toFixed(6)),
    fairOdds:Number((1/result.modelProbability).toFixed(3))
  };
}

export function selectBestPrematchMarket(candidates=[],options={}){
  const evaluated=[];
  const minEdge=finite(options.minEdge)??DEFAULT_MIN_EDGE;
  const minExpectedValue=finite(options.minExpectedValue)??DEFAULT_MIN_EXPECTED_VALUE;
  const minFamilies=finite(options.minMarketFamiliesCompared)??DEFAULT_MIN_MARKET_FAMILIES_COMPARED;
  const minRecent=finite(options.minRecentMatchesPerTeam)??DEFAULT_MIN_RECENT_MATCHES_PER_TEAM;
  const minHistorical=finite(options.minTotalHistoricalSample)??DEFAULT_MIN_TOTAL_HISTORICAL_SAMPLE;
  for(const candidate of Array.isArray(candidates)?candidates:[]){
    const validation=validatePrematchMarketCandidate(candidate,options);
    if(!validation.ok){evaluated.push({candidate,eligible:false,blockers:validation.blockers});continue;}
    const metrics=scorePrematchMarketCandidate(candidate,validation);
    const valueBlockers=[];
    if(!metrics||metrics.edge<minEdge)valueBlockers.push('MINIMUM_EDGE_REQUIRED');
    if(!metrics||metrics.expectedValue<minExpectedValue)valueBlockers.push('MINIMUM_EXPECTED_VALUE_REQUIRED');
    if(valueBlockers.length){evaluated.push({candidate,eligible:false,blockers:valueBlockers,validation,metrics});continue;}
    evaluated.push({candidate,eligible:true,validation,metrics,score:metrics.score});
  }
  const familiesEvaluated=[...new Set(evaluated.map(item=>canonicalFamily(item.candidate?.marketFamily||item.candidate?.market)).filter(Boolean))];
  const comparisonBlockers=familiesEvaluated.length<minFamilies?['PREMATCH_MARKET_COMPARISON_REQUIRED']:[];
  const eligible=evaluated.filter(item=>item.eligible)
    .sort((a,b)=>b.score-a.score||a.metrics.riskPenalty-b.metrics.riskPenalty||b.metrics.expectedValue-a.metrics.expectedValue||b.metrics.edge-a.metrics.edge);
  const selected=comparisonBlockers.length?null:(eligible[0]||null);
  const discarded=evaluated.filter(item=>!selected||item.candidate!==selected.candidate).map(item=>({
    market:item.candidate?.marketFamily||item.candidate?.market||null,
    selection:item.candidate?.selection||null,
    line:item.candidate?.line??null,
    odds:item.validation?.odds??finite(item.candidate?.bet365Odds??item.candidate?.odds),
    modelProbability:item.metrics?.modelProbability??item.validation?.modelProbability??boundedProbability(item.candidate?.modelProbability),
    winProbability:item.metrics?.winProbability??null,
    pushProbability:item.metrics?.pushProbability??null,
    lossProbability:item.metrics?.lossProbability??null,
    riskPenalty:item.metrics?.riskPenalty??null,
    edge:item.metrics?.edge??null,
    expectedValue:item.metrics?.expectedValue??null,
    fairOdds:item.metrics?.fairOdds??null,
    reason:item.eligible?'LOWER_RISK_ADJUSTED_VALUE':item.blockers.join('|')
  }));
  const ranked=eligible.map(item=>({...item.candidate,marketFamily:item.validation.family,bet365Odds:item.validation.odds,...item.metrics,rankingScore:item.score}));
  return {
    ok:Boolean(selected),
    blockers:comparisonBlockers,
    selected:selected?{...selected.candidate,marketFamily:selected.validation.family,bet365Odds:selected.validation.odds,...selected.metrics,rankingScore:selected.score}:null,
    ranked,
    discarded,
    rejected:evaluated.filter(item=>!item.eligible).map(item=>({...item.candidate,rejectionReasons:item.blockers})),
    marketFamiliesCompared:familiesEvaluated,
    comparison:{requiredFamilies:minFamilies,actualFamilies:familiesEvaluated.length,complete:familiesEvaluated.length>=minFamilies,ranked:ranked.slice(0,5).map(item=>({market:item.marketFamily,selection:item.selection,line:item.line??null,odds:item.bet365Odds,modelProbability:item.modelProbability,winProbability:item.winProbability,pushProbability:item.pushProbability,lossProbability:item.lossProbability,riskPenalty:item.riskPenalty,fairOdds:item.fairOdds,edge:item.edge,expectedValue:item.expectedValue,rankingScore:item.rankingScore})),discarded},
    evaluatedCount:evaluated.length,
    eligibleCount:eligible.length,
    safety:{bet365Required:true,prematchMaxHours:24,committeeRequired:true,vetoesActive:true,humanReviewRequired:true,automaticPublication:false,riskAdjusted:true,drawNoBetPushRequired:true,minRecentMatchesPerTeam:minRecent,minHistoricalSample:minHistorical,minEdge,minExpectedValue,minMarketFamiliesCompared:minFamilies}
  };
}

export function rankPrematchMarketCandidates(candidates=[],options={}){return selectBestPrematchMarket(candidates,options);}

export {SUPPORTED_FAMILIES,DEFAULT_MIN_MARKET_FAMILIES_COMPARED};
export default {SUPPORTED_FAMILIES,validatePrematchMarketCandidate,scorePrematchMarketCandidate,selectBestPrematchMarket,rankPrematchMarketCandidates};
