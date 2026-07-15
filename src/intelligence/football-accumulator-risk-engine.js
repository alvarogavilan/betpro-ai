const MAX_LEGS=4;
const MIN_LEGS=2;
const MIN_LEG_EDGE=0.02;
const MIN_COMBINED_EDGE=0.04;

function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function text(value){ return typeof value==='string'?value.trim():''; }
function legIdentity(leg={}){ return `${text(leg.fixtureId)}:${text(leg.market)}:${text(leg.selection)}:${number(leg.line)??''}`; }
function verifiedLeg(leg={}){
  const probability=number(leg.modelProbability);
  const decimalOdd=number(leg.decimalOdd ?? leg?.bet365Quote?.decimalOdd);
  const implied=decimalOdd&&decimalOdd>1?1/decimalOdd:null;
  const edge=probability!==null&&implied!==null?probability-implied:null;
  const blockers=[];
  if(leg.bet365Verified!==true) blockers.push('BET365_VERIFICATION_REQUIRED');
  if(leg.humanReviewRequired!==true) blockers.push('HUMAN_REVIEW_FLAG_REQUIRED');
  if(!text(leg.sportingThesis)) blockers.push('SPORTING_THESIS_REQUIRED');
  if(probability===null||probability<=0||probability>=1) blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(decimalOdd===null||decimalOdd<=1) blockers.push('VALID_DECIMAL_ODD_REQUIRED');
  if(edge===null||edge<MIN_LEG_EDGE) blockers.push('MINIMUM_LEG_EDGE_NOT_MET');
  return { ...leg,probability,decimalOdd,impliedProbability:implied,edge,blockers,eligible:blockers.length===0 };
}
function correlationBlockers(legs=[]){
  const blockers=[];
  const seen=new Set();
  for(const leg of legs){
    const id=legIdentity(leg);
    if(seen.has(id)) blockers.push('DUPLICATE_LEG');
    seen.add(id);
  }
  const byFixture=new Map();
  for(const leg of legs){
    const key=text(leg.fixtureId);
    if(!key) continue;
    const list=byFixture.get(key)||[];
    list.push(leg);
    byFixture.set(key,list);
  }
  for(const list of byFixture.values()){
    if(list.length>1 && !list.every(leg=>leg.sameGameCorrelationVerified===true)) blockers.push('UNVERIFIED_SAME_GAME_CORRELATION');
  }
  return [...new Set(blockers)];
}
function buildAccumulator(inputLegs=[]){
  const legs=Array.isArray(inputLegs)?inputLegs.map(verifiedLeg):[];
  const blockers=[];
  if(legs.length<MIN_LEGS) blockers.push('MINIMUM_LEGS_REQUIRED');
  if(legs.length>MAX_LEGS) blockers.push('MAXIMUM_LEGS_EXCEEDED');
  blockers.push(...legs.flatMap(leg=>leg.blockers));
  blockers.push(...correlationBlockers(legs));
  const combinedOdd=legs.reduce((value,leg)=>value*(leg.decimalOdd||1),1);
  const jointProbability=legs.reduce((value,leg)=>value*(leg.probability||0),1);
  const impliedProbability=combinedOdd>1?1/combinedOdd:null;
  const combinedEdge=impliedProbability===null?null:jointProbability-impliedProbability;
  if(combinedEdge===null||combinedEdge<MIN_COMBINED_EDGE) blockers.push('MINIMUM_COMBINED_EDGE_NOT_MET');
  const uniqueBlockers=[...new Set(blockers)];
  return {
    approved:uniqueBlockers.length===0,
    status:uniqueBlockers.length===0?'ACCUMULATOR_READY_FOR_HUMAN_REVIEW':'ACCUMULATOR_REJECTED',
    legs,
    combinedOdd,
    jointProbability,
    impliedProbability,
    combinedEdge,
    blockers:uniqueBlockers,
    humanReviewRequired:true,
    publish:false,
    betting:false
  };
}

module.exports={ MAX_LEGS,MIN_LEGS,MIN_LEG_EDGE,MIN_COMBINED_EDGE,verifiedLeg,correlationBlockers,buildAccumulator };