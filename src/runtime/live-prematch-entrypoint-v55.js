import runtime from './live-prematch-entrypoint-v54.js';
import {runBet365EsportsPrematchMirror,readBet365EsportsPrematchMirrorStatus} from '../operations/bet365-esports-prematch-mirror.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const PREMATCH_AUTO_LAST_RUN_KEY='operations:bet365-esports-prematch:auto:last-run:v1';
const PREMATCH_AUTO_INTERVAL_MS=60*60*1000;
function tokenFrom(request){const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&tokenFrom(request)===expected;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function lastAutoPrematchRun(env){try{const n=Number(await store(env)?.get?.(PREMATCH_AUTO_LAST_RUN_KEY));return Number.isFinite(n)?n:0;}catch{return 0;}}
async function markAutoPrematchRun(env,ms){try{await store(env)?.put?.(PREMATCH_AUTO_LAST_RUN_KEY,String(ms),{expirationTtl:3*24*60*60});}catch{}}
async function runScheduledEsportsPrematchMirror(env={},nowMs=Date.now()){
  const last=await lastAutoPrematchRun(env);if(nowMs-last<PREMATCH_AUTO_INTERVAL_MS)return{ok:true,skipped:true,reason:'PREMATCH_AUTO_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
  await markAutoPrematchRun(env,nowMs);
  try{return await runBet365EsportsPrematchMirror(env,{limit:20,horizonHours:24,nowMs});}
  catch(error){return{ok:false,at:new Date(nowMs).toISOString(),reason:text(error?.message||error)||'esports_prematch_auto_failed'};}
}
async function esportsPrematchHealthResponse(env){const [status,index]=await Promise.all([readBet365EsportsPrematchMirrorStatus(env),readBet365MultisportMirrorIndex(env,'esports')]);const events=Array.isArray(index?.events)?index.events:[];return json({ok:Boolean(status?.ok),mode:'BET365_ESPORTS_PREMATCH_RAW_MIRROR',bookmaker:'Bet365',sport:'esports',pickGenerationEnabled:false,autoSchedule:{enabled:true,intervalMinutes:60,lastRunAt:new Date(await lastAutoPrematchRun(env)||0).toISOString()},updatedAt:status?.at||index?.updatedAt||null,eventsTracked:events.length,lastCycle:status||null});}
async function esportsPrematchProbeResponse(request,env){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);const url=new URL(request.url),rawLimit=text(url.searchParams.get('limit')),rawHours=text(url.searchParams.get('horizonHours')),limit=rawLimit?Number(rawLimit):30,horizonHours=rawHours?Number(rawHours):24;if(rawLimit&&(!Number.isFinite(limit)||limit<1||limit>50))return json({ok:false,error:'limit_must_be_1_to_50'},400);if(rawHours&&(!Number.isFinite(horizonHours)||horizonHours<1||horizonHours>48))return json({ok:false,error:'horizonHours_must_be_1_to_48'},400);try{const result=await runBet365EsportsPrematchMirror(env,{limit,horizonHours});return json(result,result?.ok?200:424);}catch(error){return json({ok:false,error:text(error?.message||error)||'esports_prematch_probe_failed'},424);}}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/bet365-esports-prematch')return esportsPrematchHealthResponse(env);if(path==='/api/admin/bet365-esports/prematch-probe')return esportsPrematchProbeResponse(request,env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx),nowMs=Number(controller?.scheduledTime||Date.now()),mirror=runScheduledEsportsPrematchMirror(env,nowMs);
    const combined=Promise.allSettled([Promise.resolve(base),Promise.resolve(mirror)]);
    if(ctx?.waitUntil)ctx.waitUntil(combined);
    return combined;
  }
};

export{PREMATCH_AUTO_LAST_RUN_KEY,PREMATCH_AUTO_INTERVAL_MS,tokenFrom,adminAuthorized,lastAutoPrematchRun,markAutoPrematchRun,runScheduledEsportsPrematchMirror,esportsPrematchHealthResponse,esportsPrematchProbeResponse};
