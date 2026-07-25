import { publicPickStatus } from './worker-router-base.js';
import { readBoundedForceState, publicForceState } from './worker-router.js';

const H={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const BUILD='2026-07-25-actionable-public-audit-v73';
function clean(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function iso(value){const text=clean(value);return text&&!Number.isNaN(Date.parse(text))?new Date(text).toISOString():null;}
function unique(values){return [...new Set((Array.isArray(values)?values:[]).map(clean).filter(Boolean))].slice(0,20);}
function ageMinutes(value){const at=iso(value);if(!at)return null;return Math.max(0,Math.floor((Date.now()-Date.parse(at))/60000));}
function lane(value={}){return{lastRunAt:iso(value.lastRunAt||value.at),nearestBlocker:clean(value.nearestBlocker||value.blocker||value.reason)||null,eventsReceived:finite(value.eventsReceived),eventsAnalyzed:finite(value.eventsAnalyzed),candidates:finite(value.candidates||value.candidatesReceived),picksReadyForReview:finite(value.picksReadyForReview||value.picksReady),reviewsRequested:finite(value.reviewsRequested),blocked:finite(value.blocked),blockers:unique(value.blockers),providerError:clean(value.providerError||value.error)||null};}
export async function publicProductionAuditResponse(env={}){
 const status=await publicPickStatus(env),force=publicForceState(await readBoundedForceState(env));
 const metrics=status?.metrics||status?.scheduler?.metrics||{},lastRunAt=iso(status?.lastRunAt||status?.scheduler?.lastRunAt||metrics?.lastRunAt);
 const prematch=lane(status?.pickLanes?.prematch||{}),live=lane(status?.pickLanes?.live||{}),privateReview=status?.privateReview||{};
 const blocker=prematch.nearestBlocker||live.nearestBlocker||clean(status?.reason||status?.error)||null;
 const body={ok:true,build:BUILD,generatedAt:new Date().toISOString(),freshness:{lastRunAt,ageMinutes:ageMinutes(lastRunAt),stale:lastRunAt?ageMinutes(lastRunAt)>45:true},scheduler:{eventsReceived:finite(metrics.eventsReceived),eventsAnalyzed:finite(metrics.eventsAnalyzed),picksReadyForReview:finite(metrics.picksReadyForReview),skipped:status?.skipped===true,reason:clean(status?.reason)||null},lanes:{prematch,live},nearestCurrentBlocker:blocker,privateReview:{attempted:privateReview.attempted===true,stage:clean(privateReview.stage)||null,reviewRequested:privateReview.reviewRequested===true,messageReceiptPresent:privateReview.messageReceiptPresent===true,chatReceiptPresent:privateReview.chatReceiptPresent===true,blockers:unique(privateReview.blockers),error:clean(privateReview.error)||null,at:iso(privateReview.at)},verifiedPrivateReceiptEver:status?.verifiedPrivateReceiptEver===true,forceScan:{version:clean(force?.version)||null,attempts:finite(force?.attempts),maxAttempts:finite(force?.maxAttempts),completed:force?.completed===true},safety:{readOnly:true,providerCallsExecutedByThisRequest:0,secretsExposed:false,pickDetailsExposed:false,telegramIdsExposed:false,automaticBetting:false,payments:false}};
 return new Response(JSON.stringify(body,null,2),{headers:H});
}
export{BUILD};
export default{publicProductionAuditResponse};
