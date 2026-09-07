import runtime from './live-prematch-entrypoint-v56.js';
import {runRapidSportsPrematchMirror} from '../operations/rapid-sports-prematch-mirror.js';
import {buildRapidSportsOpportunities} from '../intelligence/rapid-sports-opportunity-orchestrator.js';
import {buildPrematchReviewRadar,readPrematchReviewRadarStatus} from '../operations/prematch-review-radar.js';
import {handoffRapidSportsExactCandidates} from '../orchestration/rapid-sports-private-review.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const LAST_KEY='operations:rapid-sports-prematch-cycle:last-run:v1';
const STATUS_KEY='operations:rapid-sports-prematch-cycle:status:v1';
const MIN_INTERVAL_MS=10*60*1000;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJson(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function put(env,key,value,ttl=2*24*60*60){try{await store(env)?.put?.(key,typeof value==='string'?value:JSON.stringify(value),{expirationTtl:ttl});}catch{}}
function rapidSportsNow(report={}){const exact=Array.isArray(report?.exactBet365VerifiedCandidates)?report.exactBet365VerifiedCandidates:[],candidates=Array.isArray(report?.candidates)?report.candidates:[],eloWatch=Array.isArray(report?.eloValueWatchlist)?report.eloValueWatchlist:[],near=Array.isArray(report?.nearReadyEvidence)?report.nearReadyEvidence:[];const bestExact=exact[0]||null,bestCandidate=candidates[0]||null,bestWatch=eloWatch[0]||null,bestNear=near[0]||null;return{decision:bestExact?'EXACT_BET365_VERIFIED_CANDIDATE':bestCandidate?'CANDIDATE_REQUIRES_EXACT_BET365_REVIEW':'NO_PICK',bestExact,bestCandidate,bestWatch,bestNear,counts:report?.counts||null,modelReady:Boolean(report?.modelReady),blockers:report?.blockers||[],pickGenerationEnabled:false};}
async function runRapidPrematchCycle(env,nowMs=Date.now()){
 let last=0;try{last=Number(await store(env)?.get?.(LAST_KEY))||0;}catch{}
 if(nowMs-last<MIN_INTERVAL_MS)return{ok:true,skipped:true,reason:'MIN_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};await put(env,LAST_KEY,String(nowMs));
 let mirror;try{mirror=await runRapidSportsPrematchMirror(env,{limit:20,horizonHours:12,nowMs});}catch(error){mirror={ok:false,reason:String(error?.message||error)}}
 let opportunities;try{opportunities=await buildRapidSportsOpportunities(env,{nowMs,maxHistory:1200,maxPrematch:100,minTrain:30,minHoldout:10,holdoutFraction:0.2,minOdds:1.4,minEdge:0.015,minEv:0.02,maxAgeSeconds:900});}catch(error){opportunities={modelReady:false,counts:null,candidates:[],exactBet365VerifiedCandidates:[],blockers:[String(error?.message||error)]};}
 let reviewHandoff={ok:true,attempted:false,results:[]};try{reviewHandoff=await handoffRapidSportsExactCandidates(env,opportunities?.exactBet365VerifiedCandidates||[],{nowMs,limit:3});}catch(error){reviewHandoff={ok:false,attempted:true,results:[],error:String(error?.message||error)}}
 let prematchReview;try{prematchReview=await buildPrematchReviewRadar(env,{nowMs,maxRows:50});}catch(error){prematchReview={mode:'MANDATORY_PREMATCH_REVIEW_RADAR',counts:null,reviewNow:[],queue:[],error:String(error?.message||error)}}
 const now=rapidSportsNow(opportunities);const status={schemaVersion:6,at:new Date(nowMs).toISOString(),ok:Boolean(mirror?.ok),mirror,counts:opportunities?.counts||null,modelReady:Boolean(opportunities?.modelReady),decision:now.decision,bestExact:now.bestExact,bestCandidate:now.bestCandidate,bestWatch:now.bestWatch,bestNear:now.bestNear,exactBet365VerifiedCandidates:(opportunities?.exactBet365VerifiedCandidates||[]).slice(0,10),reviewHandoff,candidates:(opportunities?.candidates||[]).slice(0,10),eloCandidates:(opportunities?.eloCandidates||[]).slice(0,10),prematchReview:{counts:prematchReview?.counts||null,reviewNow:(prematchReview?.reviewNow||[]).slice(0,20)},blockers:opportunities?.blockers||[]};await put(env,STATUS_KEY,status);return status;
}
async function opportunitiesResponse(env){const report=await buildRapidSportsOpportunities(env,{maxHistory:1200,maxPrematch:100,minTrain:30,minHoldout:10,holdoutFraction:0.2,minOdds:1.4,minEdge:0.015,minEv:0.02,maxAgeSeconds:900});return json({ok:true,mode:'RAPID_SPORTS_PREMATCH_THRESHOLD_EVIDENCE',...report});}
async function nowResponse(env){const report=await buildRapidSportsOpportunities(env,{maxHistory:1200,maxPrematch:100,minTrain:30,minHoldout:10,holdoutFraction:0.2,minOdds:1.4,minEdge:0.015,minEv:0.02,maxAgeSeconds:900});return json({ok:true,mode:'RAPID_SPORTS_NOW',generatedAt:new Date().toISOString(),...rapidSportsNow(report)});}
async function statusResponse(env){const status=await readJson(env,STATUS_KEY);return json({ok:Boolean(status),mode:'RAPID_SPORTS_PREMATCH_CYCLE',status});}
async function reviewRadarResponse(env){const report=await buildPrematchReviewRadar(env,{maxRows:50});return json({ok:true,...report});}
async function reviewRadarStatusResponse(env){const report=await readPrematchReviewRadarStatus(env);return json({ok:Boolean(report),mode:'MANDATORY_PREMATCH_REVIEW_RADAR_STATUS',status:report});}
export default{
 fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-sports-opportunities')return opportunitiesResponse(env).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/health/rapid-sports-now')return nowResponse(env).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/health/rapid-sports-status')return statusResponse(env);if(path==='/health/prematch-review-radar')return reviewRadarResponse(env).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/health/prematch-review-radar/status')return reviewRadarStatusResponse(env);return runtime.fetch(request,env,ctx);},
 scheduled(controller,env,ctx){const run=async()=>{await runtime.scheduled(controller,env,ctx);const extra=await runRapidPrematchCycle(env);await buildPrematchReviewRadar(env,{maxRows:50}).catch(()=>null);return extra;};if(ctx?.waitUntil){ctx.waitUntil(run().catch(()=>null));return;}return run();}
};
export{rapidSportsNow,runRapidPrematchCycle,opportunitiesResponse,nowResponse,statusResponse,reviewRadarResponse,reviewRadarStatusResponse};
