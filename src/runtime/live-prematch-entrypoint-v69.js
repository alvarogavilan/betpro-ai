import runtime from './live-prematch-entrypoint-v68.js';
import {buildRapidSportsOpportunities} from '../intelligence/rapid-sports-opportunity-orchestrator.js';
import {handoffRapidSportsCandidates} from '../orchestration/rapid-sports-private-review.js';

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
  let report;try{report=await buildRapidSportsOpportunities(env,{nowMs,maxHistory:1200,maxPrematch:100,minTrain:30,minHoldout:10,holdoutFraction:0.2,minOdds:1.40,minEdge:0.000001,minEv:0.000001,maxAgeSeconds:900});}
  catch(error){const status={ok:false,at:new Date(nowMs).toISOString(),error:String(error?.message||error)};await put(env,STATUS_KEY,status);return status;}
  const exact=Array.isArray(report?.exactBet365VerifiedCandidates)?report.exactBet365VerifiedCandidates:[];
  const compatible=exact.map(candidate=>({...candidate,status:'DERIVED_CONFIDENCE_CANDIDATE',confidenceFirstCompatibility:true}));
  let handoff;try{handoff=await handoffRapidSportsCandidates(env,compatible,{nowMs,limit:6});}
  catch(error){handoff={ok:false,attempted:true,error:String(error?.message||error),results:[]};}
  const status={ok:true,at:new Date(nowMs).toISOString(),policy:'CONFIDENCE_FIRST_POSITIVE_EV_ONLY',thresholds:{minimumOdds:1.40,minimumEdge:'>0',minimumExpectedValue:'>0',maxPrematchQuoteAgeSeconds:900},counts:{candidates:Number(report?.counts?.candidates||0),exactBet365Verified:exact.length,handoffEligible:compatible.length,handoffAttempted:Number(handoff?.results?.filter?.(r=>r?.attempted)?.length||0),handoffOk:Number(handoff?.results?.filter?.(r=>r?.ok)?.length||0)},blockers:report?.blockers||[],handoff,safety:{noFabricatedOdds:true,matchWinnerAnalysisOnlyStillEnforced:true,humanReviewRequiredForPrematch:true,automaticBetting:false}};
  await put(env,STATUS_KEY,status);return status;
}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-confidence-force')return read(env,STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);const extra=Promise.resolve(base).catch(()=>null).then(()=>runConfidenceFirstRapidReview(env,Date.now())).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}return extra;}
};
export{runConfidenceFirstRapidReview,STATUS_KEY,LAST_KEY,MIN_INTERVAL_MS};