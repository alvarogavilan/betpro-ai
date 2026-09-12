import runtime from './live-prematch-entrypoint-v55.js';
import {backfillRapidSportsSettledFair} from '../operations/rapid-sports-settled-backfill-fair.js';
import {buildRapidSportsSettledEvidence} from '../intelligence/rapid-sports-settled-evidence.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const LAST_RUN_KEY='operations:rapid-sports-settled-backfill:last-run:v2';
const CYCLE_STATUS_KEY='operations:rapid-sports-settled-backfill:cycle-status:v2';
const MIN_INTERVAL_MS=60*60*1000;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function lastRunMs(env){try{const raw=await store(env)?.get?.(LAST_RUN_KEY);const n=Number(raw);return Number.isFinite(n)?n:0;}catch{return 0;}}
async function markRun(env,ms){try{await store(env)?.put?.(LAST_RUN_KEY,String(ms),{expirationTtl:3*24*60*60});}catch{}}
async function persistCycleStatus(env,value){try{await store(env)?.put?.(CYCLE_STATUS_KEY,JSON.stringify(value),{expirationTtl:3*24*60*60});}catch{}return value;}
async function readCycleStatus(env){try{const raw=await store(env)?.get?.(CYCLE_STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function runRapidCycle(env,nowMs=Date.now()){
 const last=await lastRunMs(env);if(nowMs-last<MIN_INTERVAL_MS)return{ok:true,skipped:true,reason:'MIN_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
 await markRun(env,nowMs);
 let backfill;try{backfill=await backfillRapidSportsSettledFair(env,{limit:100,lookbackDays:60,windowDays:1,retries:0,baseDelayMs:3000,nowMs});}catch(error){backfill={ok:false,reason:text(error?.message||error)||'rapid_sports_backfill_failed'};}
 let evidence;try{evidence=await buildRapidSportsSettledEvidence(env,{nowMs,maxEvents:1200,minTrain:30,minHoldout:10,holdoutFraction:0.2});}catch(error){evidence={modelReady:false,blockers:[text(error?.message||error)||'rapid_sports_evidence_failed']};}
 return persistCycleStatus(env,{ok:Boolean(backfill?.ok),skipped:false,at:new Date(nowMs).toISOString(),backfill,evidenceSummary:{modelReady:Boolean(evidence?.modelReady),counts:evidence?.counts||null,blockers:evidence?.blockers||[],leaderboard:evidence?.leaderboard||{}}});
}
async function rapidSportsHealth(env){const [evidence,lastCycle]=await Promise.all([buildRapidSportsSettledEvidence(env,{maxEvents:1200,minTrain:30,minHoldout:10,holdoutFraction:0.2}),readCycleStatus(env)]);return json({ok:true,mode:'RAPID_SPORTS_SETTLED_EVIDENCE',pickGenerationEnabled:false,autoBackfill:{enabled:true,intervalMinutes:60,lastCycle},...evidence});}
export default{
 fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-sports-evidence')return rapidSportsHealth(env).catch(error=>json({ok:false,error:text(error?.message||error)},500));return runtime.fetch(request,env,ctx);},
 scheduled(controller,env,ctx){
   const nowMs=Number(controller?.scheduledTime||Date.now()),base=runtime.scheduled(controller,env,ctx);
   const extra=Promise.resolve(base).catch(()=>null).then(()=>runRapidCycle(env,nowMs)).catch(error=>persistCycleStatus(env,{ok:false,at:new Date(nowMs).toISOString(),reason:text(error?.message||error)||'rapid_cycle_failed'}));
   if(ctx?.waitUntil)ctx.waitUntil(extra);
   return extra;
 }
};
export{LAST_RUN_KEY,CYCLE_STATUS_KEY,MIN_INTERVAL_MS,lastRunMs,markRun,persistCycleStatus,readCycleStatus,runRapidCycle,rapidSportsHealth};
