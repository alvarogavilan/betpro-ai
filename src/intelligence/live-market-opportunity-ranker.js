const MARKET_FAMILIES = Object.freeze({
  next_goal:'goals',
  team_to_score:'goals',
  total_goals_live:'goals',
  btts_live:'goals',
  corners_live:'corners',
  cards_live:'cards',
  shots_live:'shots',
  asian_handicap_live:'handicap'
});

function finite(value){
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

function evaluateMarketOpportunity(candidate={}){
  const quote=finite(candidate?.bet365Quote?.decimalOdd??candidate?.bet365Quote?.price??candidate?.odds);
  const probability=modelProbability(candidate);
  const rejectionReasons=[];

  if(candidate?.bet365Verified!==true)rejectionReasons.push('BET365_QUOTE_NOT_VERIFIED');
  if(quote===null||quote<=1)rejectionReasons.push('INVALID_BET365_PRICE');
  if(probability===null)rejectionReasons.push('MODEL_PROBABILITY_REQUIRED');

  const impliedProbability=quote!==null&&quote>1?1/quote:null;
  const edge=probability!==null&&impliedProbability!==null?probability-impliedProbability:null;
  const expectedValue=probability!==null&&quote!==null&&quote>1?(probability*quote)-1:null;

  if(edge!==null&&edge<=0)rejectionReasons.push('NO_POSITIVE_EDGE');
  if(expectedValue!==null&&expectedValue<=0)rejectionReasons.push('NO_POSITIVE_EXPECTED_VALUE');

  const evidence=candidate?.evidence||{};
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
    selectionEligible:rejectionReasons.length===0,
    rejectionReasons
  };
}

function opportunityScore(candidate={}){
  return evaluateMarketOpportunity(candidate).opportunityScore;
}

function rankVerifiedMarketOpportunities(candidates=[]){
  return candidates
    .map(evaluateMarketOpportunity)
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
  clampProbability,
  evidenceBreadth,
  modelProbability,
  evaluateMarketOpportunity,
  opportunityScore,
  rankVerifiedMarketOpportunities
};