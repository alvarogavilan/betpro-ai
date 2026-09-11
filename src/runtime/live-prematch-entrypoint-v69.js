import runtime from './live-prematch-entrypoint-v68.js';
import {buildRapidSportsOpportunities} from '../intelligence/rapid-sports-opportunity-orchestrator.js';
import {handoffRapidSportsCandidates} from '../orchestration/rapid-sports-private-review.js';
import {sendPrematchPipelineDiagnostic} from '../operations/prematch-pipeline-telegram-diagnostic.js';
import {Bet365LiveStreamDurableObject,wakeBet365LiveStreamDurableObject} from './bet365-live-stream-durable-object.js';

// !!! DURABLE OBJECT EXPORT -- DO NOT DROP ON THE NEXT VERSION BUMP !!!
// wrangler.toml's [[durable_objects.bindings]] binds directly to whatever file wrangler.toml's
// `main` points to -- currently this one. Any future live-prematch-entrypoint-vNN.js that
// replaces this file as `main` MUST re-export Bet365LiveStreamDurableObject by name, or the
// binding silently breaks the entire production deploy.
// tests/runtime/bet365-live-stream-durable-object-export-guard.test.js enforces this by resolving
// wrangler.toml's real `main` field and asserting the export exists.

// 2026-09-12: no-op production redeploy marker. Previous Cloudflare merge builds failed
// instantaneously during a burst of concurrent merges; this comment intentionally changes no
// runtime behavior and exists only to request a clean Git-integration rebuild of current main.
const STATUS_KEY='operations:rapid-sports-confidence-force:v1';
const LAST_KEY='operations:rapid-sports-confidence-force:last-run:v1';
const MIN_INTERVAL_MS=10*60*1000;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function put(env,key,value,ttl=172800){try{await store(env)?.put?.(key,typeof value==='string'?value:JSON.stringify(value),{expirationTtl:ttl});}catch{}}
async function runConfidenceFirstRapidReview(env={},nowMs=Date.now()){
  const kv=store(env);let last=0;try{last=Number(await kv?.get?.(LAST_KEY))||0;}catch{}
  if(nowMs-last<MIN_INTERVAL_MS)return{ok:true,skipped:true,reason:'MIN_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
  await put(env,LAST_KEY,String(nowMs));
  let report;try{report=await buildRapidSportsOpportunities(env,{nowMs,maxHistory:1200,maxPrematch:100,minTrain:30,minHoldout:10,holdoutFraction:0.2,minOdds:1.40,maxAgeSeconds:900});}
  catch(error){const status={ok:false,at:new Date(nowMs).toISOString(),error:String(error?.message||error)};await put(env,STATUS_KEY,status);return status;}
  const exact=Array.isArray(report?.exactBet365VerifiedCandidates)?report.exactBet365VerifiedCandidates:[];
  let handoff;try{handoff=await handoffRapidSportsCandidates(env,exact,{nowMs,limit:6});}
  catch(error){handoff={ok:false,attempted:true,error:String(error?.message||error),results:[]};}
  const c=report?.counts||{};
  const status={ok:true,at:new Date(nowMs).toISOString(),policy:'CONFIDENCE_FIRST_VALUE_SECOND',thresholds:{minimumOdds:1.40,minimumProbability:'>0.50',minimumEdge:'>0',minimumExpectedValue:'>0',minTrain:30,minHoldout:10,maxPrematchQuoteAgeSeconds:900},counts:{observedEvents:Number(c.prematchEsports||0)+Number(c.prematchTableTennis||0),evidenceEvaluated:Number(c.evidenceGroupsEvaluated||0),evidenceReady:Number(c.evidenceGroupsReady||0),pAbove50:Number(c.pAbove50||0),oddsAbove140:Number(c.oddsAbove140||0),positiveEV:Number(c.positiveEV||0),candidates:Number(c.candidates||0),exactBet365:exact.length,committeeApproved:Number(handoff?.results?.filter?.(r=>r?.ok===true||r?.persisted===true||r?.reviewRequested===true)?.length||0),handedOff:Number(handoff?.results?.filter?.(r=>r?.attempted===true)?.length||0),reviewReady:Number(handoff?.results?.filter?.(r=>r?.reviewRequested===true||r?.persisted===true)?.length||0)},bySport:{esports:{observedEvents:Number(c.prematchEsports||0),settledHistory:Number(c.settledEsports||0)},tableTennis:{observedEvents:Number(c.prematchTableTennis||0),settledHistory:Number(c.settledTableTennis||0)}},blockers:report?.blockers||[],handoff,safety:{noFabricatedOdds:true,noFabricatedProbability:true,matchWinnerAnalysisOnlyStillEnforced:true,humanReviewRequiredForPrematch:true,automaticBetting:false}};
  await put(env,STATUS_KEY,status);return status;
}
async function bet365LiveStreamHealth(env){const woken=await wakeBet365LiveStreamDurableObject(env);return json({ok:woken.ok,woken});}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-confidence-force')return read(env,STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));if(path==='/health/bet365-live-stream')return bet365LiveStreamHealth(env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);const extra=Promise.resolve(base).catch(()=>null).then(()=>runConfidenceFirstRapidReview(env,Date.now())).catch(()=>null).then(()=>sendPrematchPipelineDiagnostic(env,{nowMs:Date.now()})).catch(()=>null).then(()=>wakeBet365LiveStreamDurableObject(env)).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}return extra;}
};
export{runConfidenceFirstRapidReview,STATUS_KEY,LAST_KEY,MIN_INTERVAL_MS,Bet365LiveStreamDurableObject};
