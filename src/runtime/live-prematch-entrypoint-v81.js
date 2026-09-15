import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v80.js';
import {runCiencianoXGreenRecovery,STATUS_KEY as X_GREEN_RECOVERY_STATUS_KEY} from '../marketing/cienciano-x-green-recovery.js';
import {fetchOwnXGrowthSnapshot,readXGrowthSnapshot} from '../marketing/x-growth-monitor.js';
import {runXContentOptimizer,readXContentOptimizer} from '../marketing/x-content-optimizer.js';
import {runXEngagementBoost,readXEngagementBoostStatus} from '../marketing/x-engagement-boost.js';
import {notifyXDiscoveryOpportunities,readXDiscoveryOpportunityNotification} from '../marketing/x-discovery-opportunity-notifier.js';
import {runXInboundMonitor,readXInboundStatus} from '../marketing/x-inbound-monitor.js';
import {runXContextualOutreach,readXContextualOutreachStatus} from '../marketing/x-contextual-outreach.js';
import {runDailyPickDigestCycle,readDailyDigestStatus,previousMadridDate} from '../operations/daily-pick-digest.js';
import {readBet365MultisportMirrorEvent,readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function text(value){return String(value??'').trim();}
function adminTokenFrom(request){const direct=text(request.headers.get('x-admin-token'));if(direct)return direct;const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):'';}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function adminAuthorized(request,env){return sameText(adminTokenFrom(request),env?.BETPRO_ADMIN_TOKEN);}
// 2026-09-15 (real CEO report: two table-tennis picks were auto-published where the Totals line
// shown did not match the real Bet365 line). Diagnosing it required reconstructing, from memory
// and code alone, what the raw odds-api.io/Bet365 mirror snapshot actually held for that fixture at
// pick-generation time -- because nothing exposed it directly, and by the time of the report the
// mirror had already been overwritten by the next ~10-minute refresh. This read-only, admin-token
// gated route (mirrors the existing football /api/admin/bet365-mirror/event) lets any future report
// be checked against the real, current raw markets array in seconds instead of guessed at.
async function multisportMirrorEventResponse(request,env){
 if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);
 const url=new URL(request.url),sport=text(url.searchParams.get('sport')),eventId=text(url.searchParams.get('eventId'));
 if(!sport||!eventId)return json({ok:false,error:'sport_and_eventId_required'},400);
 const event=await readBet365MultisportMirrorEvent(env,sport,eventId);
 return json({ok:Boolean(event),event:event||null},event?200:404);
}
async function multisportMirrorIndexResponse(request,env){
 if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);
 const url=new URL(request.url),sport=text(url.searchParams.get('sport'));
 if(!sport)return json({ok:false,error:'sport_required'},400);
 const index=await readBet365MultisportMirrorIndex(env,sport);
 return json({ok:Boolean(index),index:index||null},index?200:404);
}
async function runRecovery(env){return runCiencianoXGreenRecovery(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runGrowthMonitor(env,options={}){return fetchOwnXGrowthSnapshot(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runOptimizer(env,options={}){return runXContentOptimizer(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runEngagementBoost(env,options={}){return runXEngagementBoost(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runDiscoveryNotification(env,options={}){return notifyXDiscoveryOpportunities(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runInbound(env,options={}){return runXInboundMonitor(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runOutreach(env,options={}){return runXContextualOutreach(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
async function runDailyDigest(env,options={}){return runDailyPickDigestCycle(env,options).catch(error=>({ok:false,error:String(error?.message||error)}));}
export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/x-cienciano-green-recovery')return read(env,X_GREEN_RECOVERY_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-growth-monitor')return readXGrowthSnapshot(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-content-optimizer')return readXContentOptimizer(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-engagement-boost')return readXEngagementBoostStatus(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-discovery-opportunities')return readXDiscoveryOpportunityNotification(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-inbound')return readXInboundStatus(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/x-contextual-outreach')return readXContextualOutreachStatus(env).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/api/operations/x-contextual-outreach/force'){const result=await runOutreach(env,{nowMs:Date.now(),force:true});return json(result,result?.ok?200:502);}
  if(path==='/api/operations/x-cienciano-green-recovery/force'){const result=await runRecovery(env);return json(result,result?.ok?200:500);}
  if(path==='/api/operations/x-growth-monitor/force'){const growth=await runGrowthMonitor(env,{force:true});const optimizer=await runOptimizer(env,{snapshot:growth?.recentPosts?growth:null,now:new Date().toISOString()});return json({growth,optimizer},growth?.ok?200:502);}
  if(path==='/api/operations/x-content-optimizer/force'){const result=await runOptimizer(env,{now:new Date().toISOString()});return json(result,result?.ok?200:502);}
  if(path==='/api/operations/x-engagement-boost/force'){const result=await runEngagementBoost(env,{nowMs:Date.now()});return json(result,result?.ok?200:502);}
  if(path==='/api/operations/x-discovery-opportunities/force'){const result=await runDiscoveryNotification(env,{nowMs:Date.now()});return json(result,result?.ok?200:502);}
  if(path==='/api/operations/x-inbound/force'){const result=await runInbound(env,{nowMs:Date.now()});return json(result,result?.ok?200:502);}
  if(path==='/health/daily-digest')return readDailyDigestStatus(env).then(status=>json({ok:Boolean(status),dateKey:previousMadridDate(),status},status?200:404));
  if(path==='/api/operations/daily-digest/force'){const result=await runDailyDigest(env,{nowMs:Date.now()});return json(result,result?.ok?200:502);}
  if(path==='/api/admin/rapid-sports-mirror/event')return multisportMirrorEventResponse(request,env);
  if(path==='/api/admin/rapid-sports-mirror/index')return multisportMirrorIndexResponse(request,env);
  return runtime.fetch(request,env,ctx);
 },
 // 2026-09-15 (real CEO report: "cuando pongas ese resumen los picks del día siguiente que
 // empiecen después; ya has enviado picks para hoy"): dailyDigest used to run LAST, inside the
 // `extra` chain, strictly after `base` -- i.e. after the entire downstream live/prematch pick
 // generation-and-publish chain for this same tick had already run and potentially published a
 // new pick for the day that just started. On the one tick per day that actually rolls the Madrid
 // date over, that ordering let a brand-new day's first pick land in the channel BEFORE the
 // previous day's closing digest. Awaiting the digest check first (cheap on the other 1439 ticks:
 // one KV read to see it's disabled or already claimed for the date) guarantees the digest is sent
 // -- or at least attempted -- before this tick's own pick-generation chain runs at all.
 async scheduled(controller,env,ctx){
  const dailyDigest=await runDailyDigest(env,{nowMs:Date.now()});
  const base=runtime.scheduled(controller,env,ctx);
  const extra=Promise.resolve(base).catch(()=>null).then(async()=>{
   const recovery=await runRecovery(env);
   const growth=await runGrowthMonitor(env);
   const optimizer=await runOptimizer(env,{snapshot:growth?.recentPosts?growth:null,now:new Date().toISOString()});
   const engagement=await runEngagementBoost(env,{nowMs:Date.now()});
   const discoveryNotification=await runDiscoveryNotification(env,{nowMs:Date.now()});
   const inbound=await runInbound(env,{nowMs:Date.now()});
   const outreach=await runOutreach(env,{nowMs:Date.now()});
   return{recovery,growth,optimizer,engagement,discoveryNotification,inbound,outreach,dailyDigest};
  });
  if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
  return extra;
 }
};
export{Bet365LiveStreamDurableObject};