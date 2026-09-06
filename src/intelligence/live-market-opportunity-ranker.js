const MARKET_FAMILIES = Object.freeze({
  next_goal:'goals',
  team_to_score:'goals',
  total_goals_live:'goals',
  first_half_total_goals_live:'goals',
  btts_live:'goals',
  corners_live:'corners',
  cards_live:'cards',
  shots_live:'shots',
  asian_handicap_live:'handicap'
});

const EXACT_LINE_MARKETS=new Set(['total_goals_live','first_half_total_goals_live','corners_live','cards_live','shots_live','asian_handicap_live']);
const GOAL_LINE_MARKETS=new Set(['total_goals_live','first_half_total_goals_live']);
const DEFAULT_MIN_ODDS=1.40;
const DEFAULT_MIN_EDGE=0.03;
const DEFAULT_MIN_EXPECTED_VALUE=0.05;
const DEFAULT_MIN_SIGNAL_COUNT=3;

function finite(value){
  if(value===null||value===undefined||value==='')return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}

function clampProbability(value){
  const parsed=finite(value);
  if(parsed===null)return null;
  const normalized=parsed>1?parsed/100:parsed;
  return normalized>=0&&normalized<=1?normalized:null;
}

function evidenceBreadth(candidate={}){
  const evidence=candidate?.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};
  return Object.values(evidence).filter(value=>value!==null&&value!==undefined&&value!=='').length;
}

function modelProbability(candidate={}){
  const evidence=candidate?.evidence||{};
  return clampProbability(
    candidate.modelProbability??
    candidate.probability??
    evidence.modelProbability??
    evidence.probability
  );
}

function additionalGoalsRequired(candidate={}){
  if(!GOAL_LINE_MARKETS.has(candidate?.market))return null;
  if(String(candidate?.selection||'').trim().toLowerCase()!=='over')return null;
  const line=finite(candidate?.line),current=finite(candidate?.evidence?.scoreline?.total);
  if(line===null||current===null)return null;
  const targetTotal=Math.floor(line)+1;
  return Math.max(0,targetTotal-Math.floor(current));
}

function asianHandicapBinarySettlementSupported(line){
  const value=finite(line);
  if(value===null)return false;
  // Until BetPro has a validated multi-outcome settlement model, only x.5 Asian lines are
  // safe for the generic binary win/loss EV calculation. Integers have pushes and quarter
  // lines have half-win/half-loss outcomes, so both must fail closed.
  const fractional=Math.abs(value-Math.trunc(value));
  return Math.abs(fractional-0.5)<1e-9;
}

function evaluateMarketOpportunity(candidate={},options={}){
  const quote=finite(candidate?.bet365Quote?.decimalOdd??candidate?.bet365Quote?.price??candidate?.odds);
  const probability=modelProbability(candidate);
  const evidence=candidate?.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};
  const rejectionReasons=[];
  const minOdds=DEFAULT_MIN_ODDS;
  const minEdge=finite(options.minEdge)??DEFAULT_MIN_EDGE;
  const minExpectedValue=finite(options.minExpectedValue)??DEFAULT_MIN_EXPECTED_VALUE;
  const minSignalCount=finite(options.minSignalCount)??DEFAULT_MIN_SIGNAL_COUNT;
  const minute=finite(candidate.minute??evidence.minute);
  const signalCount=finite(candidate.signalCount??evidence.signalCount);
  const requiredGoals=additionalGoalsRequired(candidate);
  const asianSettlementSupported=candidate?.market!=='asian_handicap_live'||asianHandicapBinarySettlementSupported(candidate?.line);

  if(candidate?.bet365Verified!==true)rejectionReasons.push('BET365_QUOTE_NOT_VERIFIED');
  if(quote===null||quote<=1)rejectionReasons.push('INVALID_BET365_PRICE');
  if(quote!==null&&quote<minOdds)rejectionReasons.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(probability===null)rejectionReasons.push('MODEL_PROBABILITY_REQUIRED');
  if(!MARKET_FAMILIES[candidate.market])rejectionReasons.push('SUPPORTED_LIVE_MARKET_REQUIRED');
  if(EXACT_LINE_MARKETS.has(candidate.market)&&finite(candidate.line)===null)rejectionReasons.push('EXACT_LIVE_LINE_REQUIRED');
  if(candidate?.market==='asian_handicap_live'&&!asianSettlementSupported)rejectionReasons.push('ASIAN_HANDICAP_SETTLEMENT_MODEL_REQUIRED');
  if(requiredGoals!==null&&requiredGoals>1)rejectionReasons.push('LIVE_OVER_GOAL_LINE_REQUIRES_MULTIPLE_ADDITIONAL_GOALS');
  if(minute===null||minute<1||minute>130)rejectionReasons.push('LIVE_MINUTE_REQUIRED');
  if(signalCount===null||signalCount<minSignalCount)rejectionReasons.push('LIVE_SIGNAL_COUNT_INSUFFICIENT');

  const impliedProbability=quote!==null&&quote>1?1/quote:null;
  // For unsupported AH settlement geometry these figures remain diagnostic only; selectionEligible
  // is forced false above so they can never reach CEO approval/publication as legitimate Value.
  const edge=probability!==null&&impliedProbability!==null?probability-impliedProbability:null;
  const expectedValue=probability!==null&&quote!==null&&quote>1?(probability*quote)-1:null;

  if(edge!==null&&edge<minEdge)rejectionReasons.push('MINIMUM_LIVE_EDGE_REQUIRED');
  if(expectedValue!==null&&expectedValue<minExpectedValue)rejectionReasons.push('MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED');

  const confidence=clampProbability(candidate.confidence??evidence.confidence??evidence.score);
  const breadth=Math.min(10,evidenceBreadth(candidate));
  const edgePoints=edge===null?0:Math.max(0,Math.min(60,edge*300));
  const valuePoints=expectedValue===null?0:Math.max(0,Math.min(25,expectedValue*125));
  const confidencePoints=(confidence??0)*10;
  const evidencePoints=breadth*0.5;
  const opportunityScore=Math.max(0,Math.min(100,Math.round(edgePoints+valuePoints+confidencePoints+evidencePoints)));

  return {
    ...candidate,
    marketFamily:MARKET_FAMILIES[candidate.market]||'other',
    impliedProbability,
    modelProbability:probability,
    edge,
    expectedValue,
    opportunityScore,
    liveMinute:minute,
    liveSignalCount:signalCount,
    additionalGoalsRequired:requiredGoals,
    selectionEligible:rejectionReasons.length===0,
    rejectionReasons,
    qualityGates:{minOdds,minEdge,minExpectedValue,minSignalCount,exactLineRequired:EXACT_LINE_MARKETS.has(candidate.market),maxAdditionalGoalsForOver:1,asianHandicapBinarySettlementRequired:true}
  };
}

function opportunityScore(candidate={}){
  return evaluateMarketOpportunity(candidate).opportunityScore;
}

function rankVerifiedMarketOpportunities(candidates=[],options={}){
  return candidates
    .map(candidate=>evaluateMarketOpportunity(candidate,options))
    .filter(candidate=>candidate.selectionEligible)
    .sort((left,right)=>
      right.expectedValue-left.expectedValue||
      right.edge-left.edge||
      right.opportunityScore-left.opportunityScore||
      String(left.market).localeCompare(String(right.market))
    )
    .map((candidate,index)=>({...candidate,opportunityRank:index+1}));
}

module.exports={
  MARKET_FAMILIES,
  EXACT_LINE_MARKETS,
  GOAL_LINE_MARKETS,
  DEFAULT_MIN_ODDS,
  DEFAULT_MIN_EDGE,
  DEFAULT_MIN_EXPECTED_VALUE,
  DEFAULT_MIN_SIGNAL_COUNT,
  clampProbability,
  evidenceBreadth,
  modelProbability,
  additionalGoalsRequired,
  asianHandicapBinarySettlementSupported,
  evaluateMarketOpportunity,
  opportunityScore,
  rankVerifiedMarketOpportunities
};
