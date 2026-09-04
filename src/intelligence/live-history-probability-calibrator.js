const ranker=require('./live-market-opportunity-ranker');

const MIN_FULL_SAMPLE=25;
const MAX_HISTORY_WEIGHT=0.30;
const MAX_NEXT_GOAL_HISTORY_WEIGHT=0.15;
const H2H_PRIOR_WEIGHT_CAP=0.12;
const RECENCY_SHARE=0.25;
// A real league+season base rate (league-first-half-aggregate-context.js) is a genuine but much
// weaker signal than this exact team's own history or this exact head-to-head record -- it pools
// every team in the competition, so it says nothing about *this* team specifically. Capped well
// below both MAX_HISTORY_WEIGHT and H2H_PRIOR_WEIGHT_CAP so it can only ever fill part of the gap
// team-history leaves behind, never approach (let alone exceed) genuine team-specific signal.
const MAX_LEAGUE_PRIOR_WEIGHT=0.08;
// Mirrors league-first-half-aggregate-context.js's own MIN_LEAGUE_SAMPLE -- duplicated (not
// imported) because that module is real-source-of-truth for whether a league bucket is even
// exposed at all (fields are null below that threshold and never reach here); this local copy is
// a second, defense-in-depth guard against ever assigning weight to a thin/absent league sample.
const MIN_LEAGUE_PRIOR_SAMPLE=30;

function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function probability(value){const n=finite(value);return n!==null&&n>=0&&n<=1?n:null;}
function historicalRate(value){const n=finite(value);return n!==null&&n>=0&&n<=100?n/100:null;}
function clamp(value,min=0,max=1){return Math.max(min,Math.min(max,Number(value)));}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function invertIfNeeded(value,invert=false){const p=historicalRate(value);return p===null?null:invert?1-p:p;}
function weightedAverage(parts=[]){let numerator=0,denominator=0;for(const part of list(parts)){const p=probability(part?.probability),w=finite(part?.weight);if(p===null||w===null||w<=0)continue;numerator+=p*w;denominator+=w;}return denominator>0?numerator/denominator:null;}
function sampleReliability(sample,maxWeight=MAX_HISTORY_WEIGHT){const n=Math.max(0,finite(sample)||0);if(n<MIN_FULL_SAMPLE)return 0;return Math.min(maxWeight,(n/(n+120))*maxWeight);}
// Same shape as sampleReliability, but its own (higher) denominator: a league pools hundreds of
// real matches across many teams, so it takes a deeper real sample before the league rate earns
// its (already small) full cap -- never dominates, only supplements.
function leagueReliability(sample,maxWeight=MAX_LEAGUE_PRIOR_WEIGHT){const n=Math.max(0,finite(sample)||0);if(n<MIN_LEAGUE_PRIOR_SAMPLE)return 0;return Math.min(maxWeight,(n/(n+150))*maxWeight);}
function lineMetric(market,line){const value=finite(line);if(value===null)return null;if(market==='first_half_total_goals_live'){if(value<=0.5)return'over05Pct';if(value<=1.5)return'over15Pct';if(value<=2.5)return'over25Pct';return null;}if(market==='total_goals_live'){if(value<=0.5)return'over05Pct';if(value<=1.5)return'over15Pct';if(value<=2.5)return'over25Pct';if(value<=3.5)return'over35Pct';return null;}return null;}
function window(summary={},size=0){return object(summary?.windows?.[`last${size}`]||(size===10?summary?.recent10:null));}
function recentPrior(summary={},metric,invert=false,fullProbability=null){const full=probability(fullProbability);if(full===null)return null;const specs=[[100,0.50],[50,0.25],[25,0.15],[10,0.10]],parts=specs.map(([size,weight])=>{const observed=invertIfNeeded(window(summary,size)?.[metric],invert);return{probability:observed===null?full:observed,weight};});return weightedAverage(parts);}
function teamPrior(summary={},metric,invert=false){const full=invertIfNeeded(summary?.[metric],invert);if(full===null)return null;const recent=recentPrior(summary,metric,invert,full);return recent===null?full:weightedAverage([{probability:full,weight:1-RECENCY_SHARE},{probability:recent,weight:RECENCY_SHARE}]);}
function selectedSide(candidate={},event={},context={}){const selection=String(candidate?.selection||'').toLowerCase(),away=selection==='away'||selection===String(event?.awayTeam||'').toLowerCase();return{away,team:away?object(context?.summaries?.away):object(context?.summaries?.home),venue:away?object(context?.summaries?.away?.away):object(context?.summaries?.home?.home),h2h:away?object(context?.summaries?.headToHead?.awayTeam):object(context?.summaries?.headToHead?.homeTeam),firstHalf:away?object(context?.summaries?.firstHalf?.away):object(context?.summaries?.firstHalf?.home),h2hFirstHalf:away?object(context?.summaries?.headToHead?.firstHalf?.awayTeam):object(context?.summaries?.headToHead?.firstHalf?.homeTeam)};}
function blendH2h(basePrior,baseSample,h2hSummary={},metric,invert=false){const h2h=teamPrior(h2hSummary,metric,invert),h2hN=finite(h2hSummary?.matches)||0;if(basePrior===null)return{prior:null,h2hProbability:null,h2hSample:h2hN};if(h2h===null||h2hN<3)return{prior:basePrior,h2hProbability:null,h2hSample:h2hN};const h2hWeight=Math.min(H2H_PRIOR_WEIGHT_CAP,(h2hN/(h2hN+30))*H2H_PRIOR_WEIGHT_CAP);return{prior:weightedAverage([{probability:basePrior,weight:1-h2hWeight},{probability:h2h,weight:h2hWeight}]),h2hProbability:h2h,h2hSample:h2hN,h2hWeight};}
function totalMarketPrior(candidate={},context={}){const metric=lineMetric(candidate.market,candidate.line);if(!metric)return null;const home=object(context?.summaries?.home),away=object(context?.summaries?.away),h2h=object(context?.summaries?.headToHead?.homeTeam),invert=String(candidate.selection||'').toLowerCase()==='under',homeP=teamPrior(home,metric,invert),awayP=teamPrior(away,metric,invert),base=weightedAverage([{probability:homeP,weight:Math.sqrt(Math.max(1,finite(home.matches)||0))},{probability:awayP,weight:Math.sqrt(Math.max(1,finite(away.matches)||0))}]),sample=(finite(home.matches)||0)+(finite(away.matches)||0),blended=blendH2h(base,sample,h2h,metric,invert);return{...blended,probability:blended.prior,sample,metric,invert,leagueScope:'fullMatch',components:{home:homeP,away:awayP},kind:'team_total_history'};}
function firstHalfTotalPrior(candidate={},context={}){const metric=lineMetric(candidate.market,candidate.line);if(!metric)return null;const home=object(context?.summaries?.firstHalf?.home),away=object(context?.summaries?.firstHalf?.away),h2h=object(context?.summaries?.headToHead?.firstHalf?.homeTeam),invert=String(candidate.selection||'').toLowerCase()==='under',homeP=teamPrior(home,metric,invert),awayP=teamPrior(away,metric,invert),base=weightedAverage([{probability:homeP,weight:Math.sqrt(Math.max(1,finite(home.matches)||0))},{probability:awayP,weight:Math.sqrt(Math.max(1,finite(away.matches)||0))}]),sample=(finite(home.matches)||0)+(finite(away.matches)||0),blended=blendH2h(base,sample,h2h,metric,invert);return{...blended,probability:blended.prior,sample,metric,invert,leagueScope:'firstHalf',components:{home:homeP,away:awayP},kind:'first_half_history'};}
function bttsPrior(candidate={},context={}){const metric='bttsPct',invert=String(candidate.selection||'').toLowerCase()==='no',home=object(context?.summaries?.home),away=object(context?.summaries?.away),h2h=object(context?.summaries?.headToHead?.homeTeam),homeP=teamPrior(home,metric,invert),awayP=teamPrior(away,metric,invert),base=weightedAverage([{probability:homeP,weight:Math.sqrt(Math.max(1,finite(home.matches)||0))},{probability:awayP,weight:Math.sqrt(Math.max(1,finite(away.matches)||0))}]),sample=(finite(home.matches)||0)+(finite(away.matches)||0),blended=blendH2h(base,sample,h2h,metric,invert);return{...blended,probability:blended.prior,sample,metric,invert,leagueScope:'fullMatch',components:{home:homeP,away:awayP},kind:'btts_history'};}
function teamScorePrior(candidate={},event={},context={}){const side=selectedSide(candidate,event,context),metric='scoredPct',teamP=teamPrior(side.team,metric,false),venueP=teamPrior(side.venue,metric,false),base=weightedAverage([{probability:teamP,weight:0.72},{probability:venueP,weight:0.28}]),sample=finite(side.team.matches)||0,blended=blendH2h(base,sample,side.h2h,metric,false);return{...blended,probability:blended.prior,sample,metric,invert:false,leagueScope:'fullMatch',components:{team:teamP,venue:venueP},kind:'team_scoring_history'};}
function historicalPrior(candidate={},event={},context={}){if(context?.available!==true)return null;if(candidate.market==='first_half_total_goals_live')return firstHalfTotalPrior(candidate,context);if(candidate.market==='total_goals_live')return totalMarketPrior(candidate,context);if(candidate.market==='btts_live')return bttsPrior(candidate,context);if(candidate.market==='team_to_score'||candidate.market==='next_goal')return teamScorePrior(candidate,event,context);return null;}
// A real league+season base rate, read from context.summaries.league (attached by
// live-historical-context.js's getLiveHistoricalContext() via league-first-half-aggregate-
// context.js -- see MAX_LEAGUE_PRIOR_WEIGHT above for why this exists and why it stays capped
// small). Only ever contributes when the exact same metric/scope this candidate's team-level prior
// would have used is itself present with a real sample -- never invents a bucket, never mixes
// first-half and full-match scopes.
function leaguePriorFor(context={},prior){
  if(!prior||!prior.metric||!prior.leagueScope)return{probability:null,sample:0};
  const league=object(context?.summaries?.league),bucket=object(league?.[prior.leagueScope]);
  const raw=historicalRate(bucket?.[prior.metric]),sample=finite(bucket?.matches)||0;
  if(raw===null||sample<=0)return{probability:null,sample:0};
  return{probability:prior.invert?1-raw:raw,sample};
}
function calibrateCandidate(candidate={},event={},context={}){
  const liveProbability=probability(candidate.modelProbability);
  if(liveProbability===null)return{...candidate,historicalCalibration:{applied:false,reason:'LIVE_MODEL_PROBABILITY_REQUIRED'}};
  const prior=historicalPrior(candidate,event,context),teamProbability=prior?probability(prior.probability):null;
  const league=leaguePriorFor(context,prior);
  if(teamProbability===null&&league.probability===null)return{...candidate,historicalCalibration:{applied:false,reason:'MARKET_SPECIFIC_HISTORY_NOT_AVAILABLE'}};
  const maxWeight=candidate.market==='next_goal'?MAX_NEXT_GOAL_HISTORY_WEIGHT:MAX_HISTORY_WEIGHT;
  const teamWeight=teamProbability===null?0:sampleReliability(prior.sample,maxWeight);
  // The league prior only ever fills the share of the historical weight team-history has NOT
  // already earned (teamWeight/maxWeight) -- at full team reliability it contributes nothing, so
  // it can supplement thin/absent team signal but never dilute genuine team-specific signal.
  const rawLeagueWeight=league.probability===null?0:leagueReliability(league.sample),leagueWeight=rawLeagueWeight*(1-(teamWeight/maxWeight));
  if(teamWeight<=0&&leagueWeight<=0)return{...candidate,historicalCalibration:{applied:false,reason:'HISTORICAL_SAMPLE_TOO_SMALL',sample:prior?.sample??0,minimumSample:MIN_FULL_SAMPLE,leagueSample:league.sample,leagueMinimumSample:MIN_LEAGUE_PRIOR_SAMPLE}};
  const parts=[{probability:liveProbability,weight:Math.max(0,1-teamWeight-leagueWeight)}];
  if(teamWeight>0)parts.push({probability:teamProbability,weight:teamWeight});
  if(leagueWeight>0)parts.push({probability:league.probability,weight:leagueWeight});
  const calibrated=clamp(weightedAverage(parts),0.03,0.97);
  return{...candidate,modelProbability:calibrated,probabilitySource:'LIVE_PLUS_DEEP_VERIFIED_HISTORY_V1',
    evidence:{...object(candidate.evidence),historicalProbability:teamProbability,historicalSample:prior?.sample??0,historicalWeight:teamWeight,historicalMetric:prior?.metric??null,historicalKind:prior?.kind??null,leagueProbability:league.probability,leagueSample:league.sample,leagueWeight},
    historicalCalibration:{applied:true,liveProbability,historicalProbability:teamProbability,calibratedProbability:calibrated,historyWeight:teamWeight,sample:prior?.sample??0,metric:prior?.metric??null,kind:prior?.kind??null,h2hProbability:prior?.h2hProbability??null,h2hSample:prior?.h2hSample??0,h2hWeight:prior?.h2hWeight??0,leagueProbability:league.probability,leagueSample:league.sample,leagueWeight,components:prior?.components||{}}};
}
function sortEligible(rows=[]){return [...rows].sort((left,right)=>right.expectedValue-left.expectedValue||right.edge-left.edge||right.opportunityScore-left.opportunityScore||String(left.market).localeCompare(String(right.market))).map((row,index)=>({...row,opportunityRank:index+1}));}
function calibrateRadarWithHistoricalContext(radar={},context={},event={}){const verified=list(radar?.verifiedMarkets);if(!verified.length||context?.available!==true)return radar;const calibratedBase=verified.map(candidate=>calibrateCandidate(candidate,event,context)),evaluated=calibratedBase.map(candidate=>ranker.evaluateMarketOpportunity(candidate)),ranked=sortEligible(evaluated.filter(candidate=>candidate.selectionEligible)),discarded=evaluated.filter(candidate=>!candidate.selectionEligible),best=ranked[0]||null,pending=list(radar.pendingMarkets),missingProbability=discarded.filter(item=>list(item.rejectionReasons).includes('MODEL_PROBABILITY_REQUIRED')).length,selectedLineReady=Boolean(best?.bet365Verified===true&&best?.selectionEligible===true),coverage={...object(radar.marketCoverage),probabilityDefensible:evaluated.filter(item=>item.modelProbability!==null).length,completeForPick:selectedLineReady,selectedLineReady,blocker:selectedLineReady?null:missingProbability>0&&!best?'MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE':!best?'POSITIVE_EXPECTED_VALUE_REQUIRED':null},applied=evaluated.filter(item=>item?.historicalCalibration?.applied===true);return{...radar,verifiedMarkets:evaluated,rankedVerifiedMarkets:ranked,discardedVerifiedMarkets:discarded,bestVerifiedMarket:best,recommendedMarkets:[...ranked,...discarded,...pending],marketCoverage:coverage,marketIntelligence:{...object(radar.marketIntelligence),strategy:'HIGHEST_POSITIVE_EXPECTED_VALUE_WITH_DEEP_HISTORY_CALIBRATION',selectedMarket:best?.market||null,selectedFamily:best?.marketFamily||null,selectedLine:best?.line??null,selectedScore:best?.opportunityScore??null,selectedExpectedValue:best?.expectedValue??null,selectedEdge:best?.edge??null,selectedModelProbability:best?.modelProbability??null,selectedImpliedProbability:best?.impliedProbability??null,eligibleCandidates:ranked.length,discardedCandidates:discarded.length+pending.length,selectedLineReady,historicalCalibrationApplied:applied.length,historicalCalibrationModel:'LIVE_PLUS_DEEP_VERIFIED_HISTORY_V1'},historicalCalibration:{model:'live-history-probability-calibrator-v1',appliedCandidates:applied.length,verifiedCandidates:evaluated.length,minimumFullSample:MIN_FULL_SAMPLE,maxHistoryWeight:MAX_HISTORY_WEIGHT,maxNextGoalHistoryWeight:MAX_NEXT_GOAL_HISTORY_WEIGHT,h2hPriorWeightCap:H2H_PRIOR_WEIGHT_CAP,maxLeaguePriorWeight:MAX_LEAGUE_PRIOR_WEIGHT,minimumLeagueSample:MIN_LEAGUE_PRIOR_SAMPLE,canPromoteOrVeto:true,thresholdsUnchanged:true}};}

module.exports={MIN_FULL_SAMPLE,MAX_HISTORY_WEIGHT,MAX_NEXT_GOAL_HISTORY_WEIGHT,H2H_PRIOR_WEIGHT_CAP,RECENCY_SHARE,MAX_LEAGUE_PRIOR_WEIGHT,MIN_LEAGUE_PRIOR_SAMPLE,finite,probability,historicalRate,weightedAverage,sampleReliability,leagueReliability,lineMetric,recentPrior,teamPrior,historicalPrior,leaguePriorFor,calibrateCandidate,calibrateRadarWithHistoricalContext};