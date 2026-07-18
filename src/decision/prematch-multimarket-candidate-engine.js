const SUPPORTED_FAMILIES=Object.freeze([
  'match_winner','draw_no_bet','double_chance','asian_handicap','totals','btts','team_totals','corners','cards','shots','player_props'
]);

function text(value){return String(value??'').trim();}
function number(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function iso(value){const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:null;}
function array(value){return Array.isArray(value)?value:[];}

export function validatePrematchMarketCandidate(candidate={},context={}){
  const blockers=[];
  const family=text(candidate.marketFamily||candidate.market);
  const odds=number(candidate.bet365Odds??candidate.odds);
  const modelProbability=number(candidate.modelProbability);
  const kickoffAt=iso(candidate.kickoffAt||context.kickoffAt);
  const observedAt=iso(candidate.observedAt||context.observedAt||new Date().toISOString());
  const evidence=candidate.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};

  if(!SUPPORTED_FAMILIES.includes(family))blockers.push('SUPPORTED_MARKET_FAMILY_REQUIRED');
  if(!text(candidate.selection))blockers.push('SELECTION_REQUIRED');
  if(odds===null||odds<=1)blockers.push('VALID_BET365_ODDS_REQUIRED');
  if(candidate.bookmaker!=='Bet365'&&candidate.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(modelProbability===null||modelProbability<=0||modelProbability>=1)blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(kickoffAt===null||observedAt===null)blockers.push('VALID_TIMESTAMPS_REQUIRED');
  else if(kickoffAt<=observedAt||kickoffAt-observedAt>24*60*60*1000)blockers.push('PREMATCH_WINDOW_MAX_24H');
  if(!evidence.marketSpecific)blockers.push('MARKET_SPECIFIC_EVIDENCE_REQUIRED');
  if(!evidence.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!evidence.market)blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(family==='player_props'&&!evidence.player)blockers.push('PLAYER_SPECIFIC_EVIDENCE_REQUIRED');
  if(['corners','cards','shots','team_totals'].includes(family)&&!evidence.statistical)blockers.push('STATISTICAL_EVIDENCE_REQUIRED');
  if(candidate.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(array(candidate.vetoes).length)blockers.push('ACTIVE_COMMITTEE_VETO');
  return {ok:blockers.length===0,blockers};
}

export function scorePrematchMarketCandidate(candidate={}){
  const odds=number(candidate.bet365Odds??candidate.odds);
  const probability=number(candidate.modelProbability);
  if(odds===null||probability===null)return null;
  const impliedProbability=1/odds;
  const edge=probability-impliedProbability;
  const expectedValue=probability*odds-1;
  const evidenceQuality=Math.max(0,Math.min(1,number(candidate.evidenceQuality)??0.5));
  const marketStability=Math.max(0,Math.min(1,number(candidate.marketStability)??0.5));
  const riskPenalty=Math.max(0,Math.min(1,number(candidate.riskPenalty)??0.5));
  const score=(expectedValue*0.45)+(edge*0.25)+(evidenceQuality*0.2)+(marketStability*0.1)-(riskPenalty*0.15);
  return {score:Number(score.toFixed(6)),edge:Number(edge.toFixed(6)),expectedValue:Number(expectedValue.toFixed(6)),impliedProbability:Number(impliedProbability.toFixed(6))};
}

export function rankPrematchMarketCandidates(candidates=[],context={}){
  const accepted=[];const rejected=[];
  for(const candidate of array(candidates)){
    const validation=validatePrematchMarketCandidate(candidate,context);
    if(!validation.ok){rejected.push({...candidate,rejectionReasons:validation.blockers});continue;}
    const metrics=scorePrematchMarketCandidate(candidate);
    if(!metrics||metrics.expectedValue<=0||metrics.edge<=0){rejected.push({...candidate,rejectionReasons:['POSITIVE_VALUE_REQUIRED']});continue;}
    accepted.push({...candidate,...metrics});
  }
  accepted.sort((a,b)=>b.score-a.score||b.expectedValue-a.expectedValue||b.edge-a.edge);
  return {
    selected:accepted[0]||null,
    ranked:accepted,
    rejected,
    marketFamiliesCompared:[...new Set(accepted.map(item=>text(item.marketFamily||item.market)))],
    humanReviewRequired:true,
    automaticPublication:false
  };
}

export {SUPPORTED_FAMILIES};
export default {SUPPORTED_FAMILIES,validatePrematchMarketCandidate,scorePrematchMarketCandidate,rankPrematchMarketCandidates};
