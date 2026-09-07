import * as base from './shadow-pick-ledger.js';
import { verifyExactBet365Quote } from './bet365-exact-quote-gate.js';

export const buildShadowPickRecord=base.buildShadowPickRecord;
export const buildCeoManualOverrideShadowRecord=base.buildCeoManualOverrideShadowRecord;
export const persistCeoManualOverrideShadowRecord=base.persistCeoManualOverrideShadowRecord;
export const publicationSnapshot=base.publicationSnapshot;
export const MIN_LIVE_ODDS=base.MIN_LIVE_ODDS;
export const MAX_LIVE_REVIEW_AGE_MS=base.MAX_LIVE_REVIEW_AGE_MS;

export async function persistShadowPickRecord(env={},input={}){
  const proposal=input?.proposal&&typeof input.proposal==='object'?input.proposal:{};
  const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};
  const verified=await verifyExactBet365Quote(env,candidate,{nowMs:Date.parse(input.now||'')||Date.now()});
  if(!verified.ok)return{ok:false,blockers:verified.blockers||['BET365_EXACT_QUOTE_REQUIRED'],persisted:false,exactQuoteVerification:verified};
  const enriched={...candidate,odds:verified.verified.decimalOdd,observedAt:verified.verified.capturedAt,bet365Verified:true,exactBet365QuoteVerified:true,mirrorEventId:verified.verified.mirrorEventId};
  const nextInput={...input,proposal:{...proposal,candidate:enriched,exactBet365QuoteVerification:verified}};
  const result=await base.persistShadowPickRecord(env,nextInput);
  return{...result,exactQuoteVerification:verified};
}

export default {...base,persistShadowPickRecord};
