const SUPPORTED_FAMILIES=Object.freeze(new Set([
  'match_winner','h2h','draw_no_bet','double_chance','asian_handicap','spreads',
  'totals','over_under','btts','both_teams_to_score','team_totals','corners',
  'cards','shots','player_props'
]));

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function boundedProbability(value){const parsed=finite(value);return parsed!==null&&parsed>0&&parsed<1?parsed:null;}
function canonicalFamily(value){return text(value).toLowerCase().replaceAll('-','_').replaceAll(' ','_');}
function evidenceFor(candidate){return candidate?.evidence&&typeof candidate.evidence==='object'?candidate.evidence:{};}

export function validatePrematchMarketCandidate(candidate={},options={}){
  const blockers=[];
  const family=canonicalFamily(candidate.marketFamily||candidate.market);
  const odds=finite(candidate.bet365Odds??candidate.odds);
  const modelProbability=boundedProbability(candidate.modelProbability);
  const impliedProbability=odds&&odds>1?1/odds:null;
  const evidence=evidenceFor(candidate);
  const kickoffAt=Date.parse(candidate.kickoffAt||candidate.kickoff||'');
  const observedAt=Date.parse(candidate.observedAt||options.observedAt||new Date().toISOString());
  const hoursToKickoff=Number.isFinite(kickoffAt)&&Number.isFinite(observedAt)?(kickoffAt-observedAt)/3600000:null;

  if(!SUPPORTED_FAMILIES.has(family))blockers.push('UNSUPPORTED_MARKET_FAMILY');
  if(candidate.live===true)blockers.push('PREMATCH_ONLY');
  if(candidate.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(odds===null||odds<=1)blockers.push('VALID_BET365_ODDS_REQUIRED');
  if(modelProbability===null)blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(!text(candidate.selection))blockers.push('SELECTION_REQUIRED');
  if(['totals','over_under','team_totals','asian_handicap','spreads','corners','cards','shots','player_props'].includes(family)&&candidate.line===undefined)blockers.push('EXACT_LINE_REQUIRED');
  if(!evidence.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!evidence.market)blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(!evidence.marketSpecific)blockers.push('MARKET_SPECIFIC_EVIDENCE_REQUIRED');
  if(hoursToKickoff===null||hoursToKickoff<0||hoursToKickoff>24)blockers.push('PREMATCH_WINDOW_24H_REQUIRED');

  const edge=modelProbability!==null&&impliedProbability!==null?modelProbability-impliedProbability:null;
  const expectedValue=modelProbability!==null&&odds!==null?(modelProbability*odds)-1:null;
  return {ok:blockers.length===0,blockers,family,odds,modelProbability,impliedProbability,edge,expectedValue,hoursToKickoff};
}

function scoreCandidate(validated,candidate){
  const sampleQuality=Math.max(0,Math.min(1,finite(candidate.sampleQuality)??0.5));
  const marketFreshness=Math.max(0,Math.min(1,finite(candidate.marketFreshness)??0.5));
  const riskPenalty=Math.max(0,Math.min(1,finite(candidate.riskPenalty)??0));
  return Number((validated.expectedValue*0.45+validated.edge*0.30+sampleQuality*0.15+marketFreshness*0.10-riskPenalty*0.20).toFixed(6));
}

export function selectBestPrematchMarket(candidates=[],options={}){
  const evaluated=[];
  for(const candidate of Array.isArray(candidates)?candidates:[]){
    const validation=validatePrematchMarketCandidate(candidate,options);
    if(!validation.ok){evaluated.push({candidate,eligible:false,blockers:validation.blockers});continue;}
    evaluated.push({candidate,eligible:true,validation,score:scoreCandidate(validation,candidate)});
  }
  const eligible=evaluated.filter(item=>item.eligible&&item.validation.expectedValue>0&&item.validation.edge>0)
    .sort((a,b)=>b.score-a.score||b.validation.expectedValue-a.validation.expectedValue);
  const selected=eligible[0]||null;
  return {
    ok:Boolean(selected),
    selected:selected?{...selected.candidate,marketFamily:selected.validation.family,bet365Odds:selected.validation.odds,impliedProbability:selected.validation.impliedProbability,edge:selected.validation.edge,expectedValue:selected.validation.expectedValue,rankingScore:selected.score}:null,
    discarded:evaluated.filter(item=>!selected||item.candidate!==selected.candidate).map(item=>({market:item.candidate?.marketFamily||item.candidate?.market||null,selection:item.candidate?.selection||null,line:item.candidate?.line??null,reason:item.eligible?'LOWER_RANKED_POSITIVE_VALUE':item.blockers.join('|')})),
    evaluatedCount:evaluated.length,
    eligibleCount:eligible.length,
    safety:{bet365Required:true,prematchMaxHours:24,humanReviewRequired:true,automaticPublication:false}
  };
}

export {SUPPORTED_FAMILIES};
export default {SUPPORTED_FAMILIES,validatePrematchMarketCandidate,selectBestPrematchMarket};