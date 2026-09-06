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
const DEFAULT_PROTECTION_MIN_LOSS_REDUCTION=0.08;
const DEFAULT_PROTECTION_MIN_EV_RETENTION=0.50;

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
function protectionSide(candidate={}){
  const family=canonicalFamily(candidate.marketFamily||candidate.market);
  const selection=canonicalFamily(candidate.selection);
  if((family==='match_winner'||family==='h2h'||family==='draw_no_bet')&&(selection==='home'||selection==='away'))return selection;
  if(family==='double_chance'){
    if(['home_or_draw','1x','home_draw'].includes(selection))return'home';
    if(['away_or_draw','x2','away_draw'].includes(selection))return'away';
  }
  if(family==='asian_handicap'||family==='spreads'){
    if(selection==='home'||selection==='away')return selection;
  }
  return null;
}
function protectionTier(candidate={}){
  const family=canonicalFamily(candidate.marketFamily||candidate.market);
  if(family==='double_chance')return 3;
  if(family==='draw_no_bet')return 2;
  if(family==='asian_handicap'||family==='spreads'){
    const line=finite(candidate.line);
    if(line!==null&&line>0)return 2;
  }
  if(family==='match_winner'||family==='h2h')return 1;
  return 0;
}
function sameProtectedThesis(left={},right={}){
  const leftSide=protectionSide(left),rightSide=protectionSide(right);
  if(!leftSide||leftSide!==rightSide)return false;
  const leftEvent=text(left.eventId||left.fixtureId||left.matchId||left.event?.id);
  const rightEvent=text(right.eventId||right.fixtureId||right.matchId||right.event?.id);
  if(leftEvent&&rightEvent&&leftEvent!==rightEvent)return false;
  const leftHome=canonicalFamily(left.homeTeam||left.home||left.event?.homeTeam);
  const rightHome=canonicalFamily(right.homeTeam||right.home||right.event?.homeTeam);
  const leftAway=canonicalFamily(left.awayTeam||left.away||left.event?.awayTeam);
  const rightAway=canonicalFamily(right.awayTeam||right.away||right.event?.awayTeam);
  if(leftHome&&rightHome&&leftHome!==rightHome)return false;
  if(leftAway&&rightAway&&leftAway!==rightAway)return false;
  return true;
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
  const nonLossProbability=Math.max(0,Math.min(1,1-structuralRisk));
  // Risk-adjusted utility: positive EV still matters, but a materially safer protected market
  // must not lose automatically to a volatile 1X2 merely because the latter has a larger raw EV.
  const score=(result.expectedValue*0.35)+(result.edge*0.15)+(evidenceQuality*0.2)+(marketStability*0.1)+(nonLossProbability*0.25)-(riskPenalty*0.25);
  return {
    score:Number(score.toFixed(6)),
    edge:Number(result.edge.toFixed(6)),
    expectedValue:Number(result.expectedValue.toFixed(6)),
    impliedProbability:Number(result.impliedProbability.toFixed(6)),
    modelProbability:Number(result.modelProbability.toFixed(6)),
    winProbability:Number(result.winProbability.toFixed(6)),
    pushProbability:Number(result.pushProbability.toFixed(6)),
    lossProbability:Number(result.lossProbability.toFixed(6)),
    nonLossProbability:Number(nonLossProbability.toFixed(6)),
    riskPenalty:Number(riskPenalty.toFixed(6)),
    fairOdds:Number((1/result.modelProbability).toFixed(3)),
    protectionTier:protectionTier(candidate)
  };
}

function protectedAlternativeFor(selected,eligible=[],options={}){
  if(!selected||!selected.candidate)return null;
  const selectedTier=protectionTier(selected.candidate);
  if(selectedTier!==1)return null;
  const minLossReduction=finite(options.protectionMinLossReduction)??DEFAULT_PROTECTION_MIN_LOSS_REDUCTION;
  const minEvRetention=finite(options.protectionMinEvRetention)??DEFAULT_PROTECTION_MIN_EV_RETENTION;
  const baseLoss=selected.metrics?.lossProbability;
  const baseEv=selected.metrics?.expectedValue;
  if(baseLoss===null||baseLoss===undefined||baseEv===null||baseEv===undefined)return null;
  const alternatives=eligible.filter(item=>item!==selected&&protectionTier(item.candidate)>selectedTier&&sameProtectedThesis(selected.candidate,item.candidate))
    .filter(item=>item.metrics&&item.metrics.lossProbability<=baseLoss-minLossReduction)
    .filter(item=>item.metrics.expectedValue>=Math.max(0,baseEv*minEvRetention))
    .sort((a,b)=>a.metrics.lossProbability-b.metrics.lossProbability||b.score-a.score||b.metrics.expectedValue-a.metrics.expectedValue);
  return alternatives[0]||null;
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
  const rawSelected=comparisonBlockers.length?null:(eligible[0]||null);
  const protectionOverride=protectedAlternativeFor(rawSelected,eligible,options);
  const selected=protectionOverride||rawSelected;
  const discarded=evaluated.filter(item=>!selected||item.candidate!==selected.candidate).map(item=>({
    market:item.candidate?.marketFamily||item.candidate?.market||null,
    selection:item.candidate?.selection||null,
    line:item.candidate?.line??null,
    odds:item.validation?.odds??finite(item.candidate?.bet365Odds??item.candidate?.odds),
    modelProbability:item.metrics?.modelProbability??item.validation?.modelProbability??boundedProbability(item.candidate?.modelProbability),
    winProbability:item.metrics?.winProbability??null,
    pushProbability:item.metrics?.pushProbability??null,
    lossProbability:item.metrics?.lossProbability??null,
    nonLossProbability:item.metrics?.nonLossProbability??null,
    riskPenalty:item.metrics?.riskPenalty??null,
    edge:item.metrics?.edge??null,
    expectedValue:item.metrics?.expectedValue??null,
    fairOdds:item.metrics?.fairOdds??null,
    reason:item.eligible?(protectionOverride&&item===rawSelected?'PROTECTED_MARKET_PREFERRED':'LOWER_RISK_ADJUSTED_VALUE'):item.blockers.join('|')
  }));
  const ranked=eligible.map(item=>({...item.candidate,marketFamily:item.validation.family,bet365Odds:item.validation.odds,...item.metrics,rankingScore:item.score}));
  const selectedPayload=selected?{...selected.candidate,marketFamily:selected.validation.family,bet365Odds:selected.validation.odds,...selected.metrics,rankingScore:selected.score,selectionReason:protectionOverride?'PROTECTED_VALUE_PREFERRED':'BEST_RISK_ADJUSTED_VALUE'}:null;
  return {
    ok:Boolean(selected),
    blockers:comparisonBlockers,
    selected:selectedPayload,
    ranked,
    discarded,
    rejected:evaluated.filter(item=>!item.eligible).map(item=>({...item.candidate,rejectionReasons:item.blockers})),
    marketFamiliesCompared:familiesEvaluated,
    comparison:{requiredFamilies:minFamilies,actualFamilies:familiesEvaluated.length,complete:familiesEvaluated.length>=minFamilies,ranked:ranked.slice(0,5).map(item=>({market:item.marketFamily,selection:item.selection,line:item.line??null,odds:item.bet365Odds,modelProbability:item.modelProbability,winProbability:item.winProbability,pushProbability:item.pushProbability,lossProbability:item.lossProbability,nonLossProbability:item.nonLossProbability,riskPenalty:item.riskPenalty,fairOdds:item.fairOdds,edge:item.edge,expectedValue:item.expectedValue,rankingScore:item.rankingScore,protectionTier:item.protectionTier})),discarded},
    protection:{applied:Boolean(protectionOverride),aggressiveMarket:rawSelected?.validation?.family??null,selectedMarket:selected?.validation?.family??null,minLossReduction:finite(options.protectionMinLossReduction)??DEFAULT_PROTECTION_MIN_LOSS_REDUCTION,minEvRetention:finite(options.protectionMinEvRetention)??DEFAULT_PROTECTION_MIN_EV_RETENTION},
    evaluatedCount:evaluated.length,
    eligibleCount:eligible.length,
    safety:{bet365Required:true,prematchMaxHours:24,committeeRequired:true,vetoesActive:true,humanReviewRequired:true,automaticPublication:false,riskAdjusted:true,protectedMarketPreference:true,drawNoBetPushRequired:true,minRecentMatchesPerTeam:minRecent,minHistoricalSample:minHistorical,minEdge,minExpectedValue,minMarketFamiliesCompared:minFamilies}
  };
}

export function rankPrematchMarketCandidates(candidates=[],options={}){return selectBestPrematchMarket(candidates,options);}

export {SUPPORTED_FAMILIES,DEFAULT_MIN_MARKET_FAMILIES_COMPARED,DEFAULT_PROTECTION_MIN_LOSS_REDUCTION,DEFAULT_PROTECTION_MIN_EV_RETENTION};
export default {SUPPORTED_FAMILIES,validatePrematchMarketCandidate,scorePrematchMarketCandidate,selectBestPrematchMarket,rankPrematchMarketCandidates};
