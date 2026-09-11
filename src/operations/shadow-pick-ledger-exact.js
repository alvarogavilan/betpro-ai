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
    return verifyRapidSportsExactBet365Quote(env,rapid,{nowMs,maxAgeMs});
  }
  return verifyExactBet365Quote(env,candidate,{nowMs});
}
function verifiedFields(verified={},candidate={}){
  const row=verified?.verified||{};
  const odd=Number(row.decimalOdd??row.odds);
  return{odds:Number.isFinite(odd)?odd:candidate.odds,observedAt:row.capturedAt||candidate.observedAt,bet365Verified:true,exactBet365QuoteVerified:true,mirrorEventId:row.mirrorEventId||row.eventId||candidate.fixtureId||candidate.eventId||null};
}

export async function persistShadowPickRecord(env={},input={}){
  const proposal=input?.proposal&&typeof input.proposal==='object'?input.proposal:{};
  const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};
  const nowMs=Date.parse(input.now||'')||Date.now();
  const verified=await verifyProposalExactBet365(env,proposal,candidate,nowMs);
  if(!verified.ok)return{ok:false,blockers:verified.blockers||['BET365_EXACT_QUOTE_REQUIRED'],persisted:false,exactQuoteVerification:verified};
  const enriched={...candidate,...verifiedFields(verified,candidate)};
  const nextInput={...input,proposal:{...proposal,candidate:enriched,exactBet365QuoteVerification:verified}};
  const result=await base.persistShadowPickRecord(env,nextInput);
  return{...result,exactQuoteVerification:verified};
}

export{proposalSport,isRapidSport,rapidCandidateFromProposal,verifyProposalExactBet365,verifiedFields};
export default {...base,persistShadowPickRecord};
