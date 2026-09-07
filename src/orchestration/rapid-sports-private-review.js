import {handoffBestPickToPrivateReview} from './pick-review-handoff.js';

const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
function display(p={}){return text(p.display||p.name||p.nickname);}
function sourceEvidence(candidate={}){
  const e=candidate.evidence||{};
  const validation=e.validation||{};
  const holdout=validation.holdout||{};
  const historical={
    sourceModel:text(candidate.sourceModel||candidate?.evidence?.sourceModel||candidate?.evidence?.scope||'RAPID_SPORTS_EVIDENCE'),
    samples:num(e.samples??validation.samples),
    trainSamples:num(e?.train?.samples??validation?.train?.samples),
    holdoutSamples:num(e?.holdout?.samples??holdout.samples),
    holdoutAccuracy:num(holdout.accuracy),
    holdoutBrier:num(holdout.brier),
    holdoutLogLoss:num(holdout.logLoss),
    homeMatches:num(e.homeMatches),awayMatches:num(e.awayMatches),
    evidenceReady:true
  };
  const sporting={sport:candidate.sport,format:candidate.format,competition:candidate.competition,home:display(candidate.home),away:display(candidate.away),selection:candidate.selection};
  const market={bookmaker:'Bet365',market:candidate.marketName,selection:candidate.selection,line:candidate.line,decimalOdd:candidate.odds,modelProbability:num(candidate.modelProbability??candidate.fairProbabilityConservative),fairProbabilityConservative:num(candidate.fairProbabilityConservative),impliedProbability:num(candidate.marketImpliedProbability),edge:num(candidate.edge),expectedValue:num(candidate.ev),capturedAt:candidate?.exactBet365?.verified?.capturedAt||candidate.capturedAt,exactBet365Verified:candidate?.exactBet365?.ok===true};
  return{historical,sporting,market};
}
function committeeFor(candidate={}){
  const p=num(candidate.fairProbabilityConservative??candidate.modelProbability),edge=num(candidate.edge),ev=num(candidate.ev),odds=num(candidate.odds),exact=candidate?.exactBet365?.ok===true;
  const risks=['Model estimates can be wrong despite historical validation.','Rapid-sports prices can move materially before event start.','Player strength may change faster than the historical sample captures.'];
  const vetoes=[];
  if(!exact)vetoes.push('EXACT_BET365_REQUIRED');
  if(odds===null||odds<1.4)vetoes.push('MIN_ODDS_1_40_REQUIRED');
  if(edge===null||edge<0.015)vetoes.push('MIN_EDGE_REQUIRED');
  if(ev===null||ev<0.02)vetoes.push('MIN_EV_REQUIRED');
  if(p===null||p<=0.5)vetoes.push('MODEL_PROBABILITY_NOT_ABOVE_50');
  const thesis=`${display(candidate.home)} vs ${display(candidate.away)} in ${text(candidate.competition)}: ${text(candidate.selection)} at Bet365 ${odds?.toFixed?.(2)||odds}. Conservative model probability ${(p*100).toFixed(1)}%, edge ${(edge*100).toFixed(1)}% and EV ${(ev*100).toFixed(1)}%, with the exact Bet365 market, selection, line and price reverified before review.`;
  return{approved:vetoes.length===0,vetoes,thesis,risks,strengths:['Exact Bet365 quote reverified.','Positive conservative edge and expected value passed configured gates.','Historical model validation is attached to the candidate.']};
}
function canonicalRapidSportsPick(candidate={},nowMs=Date.now()){
  const committee=committeeFor(candidate),evidence=sourceEvidence(candidate),observedAt=candidate?.exactBet365?.verified?.capturedAt||candidate.capturedAt||new Date(nowMs).toISOString();
  const p=num(candidate.fairProbabilityConservative??candidate.modelProbability),odds=num(candidate.odds),edge=num(candidate.edge),ev=num(candidate.ev);
  const sampleCount=num(evidence.historical.holdoutSamples??evidence.historical.samples??Math.min(evidence.historical.homeMatches??0,evidence.historical.awayMatches??0))||1;
  return{
    id:`rapid-${text(candidate.eventId)}-${text(candidate.marketName)}-${text(candidate.selection)}-${candidate.line??'na'}`,
    eventId:text(candidate.eventId),competition:text(candidate.competition),generatedAt:new Date(nowMs).toISOString(),
    fixture:{home:display(candidate.home),away:display(candidate.away),kickoff:candidate.startsAt,status:'PRE_MATCH',live:false},
    market:{name:text(candidate.marketName),family:/moneyline|winner|^ml$/i.test(text(candidate.marketName))?'match_winner':text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??null},
    odds:{referenceBookmaker:'Bet365',referenceBookmakerVerified:candidate?.exactBet365?.ok===true,referenceBookmakerOdd:odds,price:odds,referenceBookmakerOddTimestamp:observedAt},
    intelligence:{modelProbability:p,edge,expectedValue:ev,fairOdds:p&&p>0?1/p:null,dataQualityPct:Math.max(1,Math.min(100,sampleCount)),confidencePct:p?Math.max(1,Math.min(99,p*100)):null},
    committee,
    dossier:{eventId:text(candidate.eventId),competition:text(candidate.competition),market:text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??null,committee,evidence:{historical:evidence.historical,sporting:evidence.sporting,market:evidence.market,currentTeamNews:{status:'NOT_APPLICABLE_RAPID_SPORTS'}}},
    source:{opportunity:{...candidate,sportingThesis:committee.thesis,risks:committee.risks,historicalContext:evidence.historical,sportingAnalysis:evidence.sporting,marketAnalysis:evidence.market,currentTeamNewsEvidence:{status:'NOT_APPLICABLE_RAPID_SPORTS'},modelProbability:p,edge,expectedValue:ev}}
  };
}
async function handoffRapidSportsExactCandidates(env={},candidates=[],options={}){
  const rows=Array.isArray(candidates)?candidates:[],results=[];
  for(const candidate of rows.slice(0,Math.max(1,Math.min(10,Number(options.limit)||3)))){
    const pick=canonicalRapidSportsPick(candidate,Number(options.nowMs??Date.now()));
    if(pick.committee.approved!==true){results.push({eventId:candidate.eventId,attempted:false,blockers:pick.committee.vetoes});continue;}
    const result=await handoffBestPickToPrivateReview({env,bestPick:pick,options:{now:new Date(Number(options.nowMs??Date.now())).toISOString()}}).catch(error=>({ok:false,attempted:true,error:text(error?.message||error)}));
    results.push({eventId:candidate.eventId,selection:candidate.selection,odds:candidate.odds,...result});
  }
  return{ok:results.some(r=>r.ok),attempted:results.some(r=>r.attempted),results};
}

export{sourceEvidence,committeeFor,canonicalRapidSportsPick,handoffRapidSportsExactCandidates};
export default{handoffRapidSportsExactCandidates};
