import { publicPickStatus } from './worker-router-base.js';
import { readBoundedForceState, publicForceState } from './worker-router.js';

const H={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const BUILD='runtime-build-truth-v87';
function clean(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function iso(value){const text=clean(value);return text&&!Number.isNaN(Date.parse(text))?new Date(text).toISOString():null;}
function unique(values){return [...new Set((Array.isArray(values)?values:[]).map(clean).filter(Boolean))].slice(0,20);}
function ageMinutes(value){const at=iso(value);if(!at)return null;return Math.max(0,Math.floor((Date.now()-Date.parse(at))/60000));}
function lane(value={}){return{lastRunAt:iso(value.lastRunAt||value.at),nearestBlocker:clean(value.nearestBlocker||value.blocker||value.reason)||null,eventsReceived:finite(value.eventsReceived),eventsAnalyzed:finite(value.eventsAnalyzed),candidates:finite(value.candidates||value.candidatesReceived),picksReadyForReview:finite(value.picksReadyForReview||value.picksReady),reviewsRequested:finite(value.reviewsRequested),blocked:finite(value.blocked),blockers:unique(value.blockers),providerError:clean(value.providerError||value.error)||null};}
function routeBlocker(raw,picksReady=0,verifiedReceipt=false){
 const blocker=clean(raw).toUpperCase()||(picksReady>0?'PENDING_HUMAN_REVIEW':'NO_CURRENT_BLOCKER_REPORTED');
 const routes=[
  {match:/PENDING_HUMAN_REVIEW|PICK_READY|REVIEW_READY/,category:'PICK_READY_FOR_HUMAN_REVIEW',priority:1,action:'Preserve the candidate and Shadow Ledger record, confirm the private Telegram receipt and present it for human approval.'},
  {match:/TELEGRAM|PRIVATE_REVIEW|RECEIPT/,category:'PRIVATE_REVIEW_DELIVERY',priority:2,action:'Repair only private-review delivery or receipt persistence; keep the validated candidate unchanged.'},
  {match:/BET365|BOOKMAKER|EXACT_MARKET|MARKET_IDENTITY|QUOTE/,category:'BET365_OR_EXACT_MARKET',priority:3,action:'Repair the Bet365 exact market, selection, line or freshness join without substituting another reference bookmaker.'},
  {match:/API_FOOTBALL|FIXTURE|LIVE_STAT|STATISTICS|PROVIDER|RATE_LIMIT|QUOTA/,category:'PROVIDER_OR_LIVE_STATISTICS',priority:4,action:'Use cache, bounded retries and matched-fixture targeting to restore real fixtures or statistics without fabrication.'},
  {match:/HISTORICAL|SPORTING_EVIDENCE|MARKET_EVIDENCE|INTELLIGENCE_EVIDENCE|EVIDENCE_JOIN/,category:'EVIDENCE_JOIN',priority:5,action:'Repair only the missing historical, sporting or market evidence join for the identified fixture.'},
  {match:/VALUE|PROBABILITY|EDGE|EV/,category:'PROBABILITY_OR_VALUE',priority:6,action:'Audit probability, implied probability, edge and expected-value inputs without reducing thresholds.'},
  {match:/COMMITTEE|VETO|REJECTED/,category:'COMMITTEE_DECISION',priority:7,action:'Expose the exact committee veto and correct only invalid or missing inputs; preserve legitimate vetoes.'},
  {match:/STALE|UNREADABLE|NO_CURRENT|AUDIT/,category:'OBSERVABILITY',priority:8,action:'Restore fresh persisted production evidence before changing decision logic.'}
 ];
 const route=routes.find(item=>item.match.test(blocker))||{category:'UNCLASSIFIED_CURRENT_BLOCKER',priority:9,action:'Inspect the current persisted runtime result and correct one reproducible blocker only.'};
 return{blocker,category:route.category,priority:route.priority,recommendedAction:route.action,picksReadyForReview:picksReady,verifiedPrivateReceipt:verifiedReceipt,nextMilestone:picksReady>0&&!verifiedReceipt?'PRIVATE_REVIEW_RECEIPT':picksReady>0?'HUMAN_APPROVAL':'PENDING_HUMAN_REVIEW'};
}
export async function publicProductionAuditResponse(env={}){
 const status=await publicPickStatus(env),force=publicForceState(await readBoundedForceState(env));
 const metrics=status?.metrics||status?.scheduler?.metrics||{},lastRunAt=iso(status?.lastRunAt||status?.scheduler?.lastRunAt||metrics?.lastRunAt);
 const prematch=lane(status?.pickLanes?.prematch||{}),live=lane(status?.pickLanes?.live||{}),privateReview=status?.privateReview||{};
 const blocker=prematch.nearestBlocker||live.nearestBlocker||clean(status?.reason||status?.error)||null;
 const picksReady=Math.max(0,finite(metrics.picksReadyForReview)||0,finite(prematch.picksReadyForReview)||0,finite(live.picksReadyForReview)||0);
 const verifiedReceipt=status?.verifiedPrivateReceiptEver===true;
 const runtimeBuild=clean(env.BETPRO_RUNTIME_BUILD)||BUILD;
 const body={ok:true,build:BUILD,runtimeBuild,generatedAt:new Date().toISOString(),freshness:{lastRunAt,ageMinutes:ageMinutes(lastRunAt),stale:lastRunAt?ageMinutes(lastRunAt)>45:true},scheduler:{eventsReceived:finite(metrics.eventsReceived),eventsAnalyzed:finite(metrics.eventsAnalyzed),picksReadyForReview:picksReady,skipped:status?.skipped===true,reason:clean(status?.reason)||null},lanes:{prematch,live},nearestCurrentBlocker:blocker,autonomousNextAction:routeBlocker(blocker,picksReady,verifiedReceipt),privateReview:{attempted:privateReview.attempted===true,stage:clean(privateReview.stage)||null,reviewRequested:privateReview.reviewRequested===true,messageReceiptPresent:privateReview.messageReceiptPresent===true,chatReceiptPresent:privateReview.chatReceiptPresent===true,blockers:unique(privateReview.blockers),error:clean(privateReview.error)||null,at:iso(privateReview.at)},verifiedPrivateReceiptEver:verifiedReceipt,forceScan:{version:clean(force?.version)||null,attempts:finite(force?.attempts),maxAttempts:finite(force?.maxAttempts),completed:force?.completed===true},safety:{readOnly:true,providerCallsExecutedByThisRequest:0,secretsExposed:false,pickDetailsExposed:false,telegramIdsExposed:false,automaticBetting:false,payments:false,thresholdsChanged:false}};
 return new Response(JSON.stringify(body,null,2),{headers:H});
}
export{BUILD};
export default{publicProductionAuditResponse};
