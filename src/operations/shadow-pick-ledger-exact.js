import * as base from './shadow-pick-ledger.js';
import { verifyExactBet365Quote } from './bet365-exact-quote-gate.js';
import { verifyRapidSportsExactBet365Quote } from './rapid-sports-exact-quote-gate.js';

export const buildShadowPickRecord=base.buildShadowPickRecord;
export const buildCeoManualOverrideShadowRecord=base.buildCeoManualOverrideShadowRecord;
export const persistCeoManualOverrideShadowRecord=base.persistCeoManualOverrideShadowRecord;
export const publicationSnapshot=base.publicationSnapshot;
export const MIN_LIVE_ODDS=base.MIN_LIVE_ODDS;
export const MAX_LIVE_REVIEW_AGE_MS=base.MAX_LIVE_REVIEW_AGE_MS;

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
function proposalSport(proposal={},candidate={}){return lower(candidate.sport||proposal?.evidence?.sporting?.sport||proposal?.sportingEvidence?.sport);}
function isRapidSport(sport=''){const s=lower(sport);return s==='esports'||s==='table_tennis'||s==='table-tennis';}
function rapidCandidateFromProposal(proposal={},candidate={}){
  const sport=proposalSport(proposal,candidate);
  return{eventId:text(candidate.eventId||candidate.fixtureId),sport,phase:candidate.live===true?'LIVE':'PREMATCH',marketName:text(candidate.marketName||candidate.market),selection:text(candidate.selection),line:candidate.line??null,odds:candidate.odds,capturedAt:candidate.observedAt||null};
}
async function verifyProposalExactBet365(env={},proposal={},candidate={},nowMs=Date.now()){
  const sport=proposalSport(proposal,candidate);
  if(isRapidSport(sport)){
    const rapid=rapidCandidateFromProposal(proposal,candidate),maxAgeMs=candidate.live===true?60_000:900_000;
    return verifyRapidSportsExactBet365Quote(env,rapid,{nowMs,maxAgeMs,allowSafeReprice:true});
  }
  return verifyExactBet365Quote(env,candidate,{nowMs});
}
function verifiedFields(verified={},candidate={}){
  const row=verified?.verified||{};
  const odd=Number(row.decimalOdd??row.odds);
  return{odds:Number.isFinite(odd)?odd:candidate.odds,observedAt:row.capturedAt||candidate.observedAt,bet365Verified:true,exactBet365QuoteVerified:true,mirrorEventId:row.mirrorEventId||row.eventId||candidate.fixtureId||candidate.eventId||null};
}
function repriceRapidProposal(proposal={},candidate={},verified={}){
  const p=num(proposal.modelProbability??candidate.modelProbability),odds=num(candidate.odds),blockers=[];
  if(p===null||p<=0.5)blockers.push('MODEL_PROBABILITY_NOT_ABOVE_50');
  if(odds===null||odds<1.40)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  const implied=odds&&odds>1?1/odds:null,edge=p!==null&&implied!==null?p-implied:null,ev=p!==null&&odds!==null?p*odds-1:null;
  if(edge===null||edge<=0)blockers.push('POSITIVE_EDGE_REQUIRED_AFTER_REPRICE');
  if(ev===null||ev<=0)blockers.push('POSITIVE_EV_REQUIRED_AFTER_REPRICE');
  if(blockers.length)return{ok:false,blockers:[...new Set(blockers)],proposal:null};
  const marketEvidence={...(proposal.marketEvidence||proposal?.evidence?.market||{}),decimalOdd:odds,impliedProbability:implied,edge,expectedValue:ev,capturedAt:candidate.observedAt,exactBet365Verified:true,repriced:verified?.repriced===true,previousOdd:verified?.previousOdd??null};
  const nextCandidate={...candidate,impliedProbability:implied,edge,expectedValue:ev,marketEvidence};
  const evidence={...(proposal.evidence||{}),market:marketEvidence};
  return{ok:true,blockers:[],proposal:{...proposal,candidate:nextCandidate,modelProbability:p,impliedProbability:implied,edge,expectedValue:ev,marketEvidence,evidence,exactBet365QuoteVerification:verified}};
}

export async function persistShadowPickRecord(env={},input={}){
  const proposal=input?.proposal&&typeof input.proposal==='object'?input.proposal:{};
  const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};
  const nowMs=Date.parse(input.now||'')||Date.now(),sport=proposalSport(proposal,candidate);
  const verified=await verifyProposalExactBet365(env,proposal,candidate,nowMs);
  if(!verified.ok)return{ok:false,blockers:verified.blockers||['BET365_EXACT_QUOTE_REQUIRED'],persisted:false,exactQuoteVerification:verified};
  const enriched={...candidate,...verifiedFields(verified,candidate)};
  let nextProposal={...proposal,candidate:enriched,exactBet365QuoteVerification:verified};
  if(isRapidSport(sport)){
    const repriced=repriceRapidProposal(nextProposal,enriched,verified);
    if(!repriced.ok)return{ok:false,blockers:repriced.blockers,persisted:false,exactQuoteVerification:verified,repriceRejected:true};
    nextProposal=repriced.proposal;
  }
  const nextInput={...input,proposal:nextProposal};
  const result=await base.persistShadowPickRecord(env,nextInput);
  return{...result,exactQuoteVerification:verified,repriced:verified?.repriced===true,previousOdd:verified?.previousOdd??null,currentOdd:verified?.currentOdd??nextProposal?.candidate?.odds??null};
}

export{proposalSport,isRapidSport,rapidCandidateFromProposal,verifyProposalExactBet365,verifiedFields,repriceRapidProposal};
export default {...base,persistShadowPickRecord};
