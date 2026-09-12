import runtime from './live-prematch-entrypoint-v54.js';
import {runBet365EsportsPrematchMirror,readBet365EsportsPrematchMirrorStatus} from '../operations/bet365-esports-prematch-mirror.js';
import {runBet365TableTennisPrematchMirror,readBet365TableTennisPrematchMirrorStatus} from '../operations/bet365-table-tennis-prematch-mirror.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
// PREMATCH quotes are rejected after 900s elsewhere in the governed funnel. Refreshing only
// once per hour made esports/table-tennis structurally stale for ~45 minutes of every hour.
// Ten minutes keeps the mirror continuously inside the 15-minute freshness gate without
// weakening any probability, evidence, Bet365 or human-review requirement.
const PREMATCH_AUTO_INTERVAL_MS=10*60*1000;
const ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY='operations:bet365-esports-prematch:auto:last-run:v1';
const TT_PREMATCH_AUTO_LAST_RUN_KEY='operations:bet365-table-tennis-prematch:auto:last-run:v1';
const PREMATCH_AUTO_LAST_RUN_KEY=ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY;
function tokenFrom(request){const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&tokenFrom(request)===expected;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function lastRunFor(env,key){try{const n=Number(await store(env)?.get?.(key));return Number.isFinite(n)?n:0;}catch{return 0;}}
async function markRunFor(env,key,ms){try{await store(env)?.put?.(key,String(ms),{expirationTtl:3*24*60*60});}catch{}}
async function lastAutoPrematchRun(env){return lastRunFor(env,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY);}
async function markAutoPrematchRun(env,ms){return markRunFor(env,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY,ms);}
async function runScheduledEsportsPrematchMirror(env={},nowMs=Date.now()){
  const last=await lastRunFor(env,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY);if(nowMs-last<PREMATCH_AUTO_INTERVAL_MS)return{ok:true,skipped:true,reason:'PREMATCH_AUTO_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
  await markRunFor(env,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY,nowMs);
  try{return await runBet365EsportsPrematchMirror(env,{limit:50,horizonHours:24,nowMs});}
  catch(error){return{ok:false,at:new Date(nowMs).toISOString(),reason:text(error?.message||error)||'esports_prematch_auto_failed'};}
}
async function runScheduledTableTennisPrematchMirror(env={},nowMs=Date.now()){
  const last=await lastRunFor(env,TT_PREMATCH_AUTO_LAST_RUN_KEY);if(nowMs-last<PREMATCH_AUTO_INTERVAL_MS)return{ok:true,skipped:true,reason:'PREMATCH_AUTO_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
  await markRunFor(env,TT_PREMATCH_AUTO_LAST_RUN_KEY,nowMs);
  try{return await runBet365TableTennisPrematchMirror(env,{limit:40,horizonHours:24,nowMs});}
  catch(error){return{ok:false,at:new Date(nowMs).toISOString(),reason:text(error?.message||error)||'table_tennis_prematch_auto_failed'};}
}
async function prematchHealth(env,sport,statusReader,key){const [status,index,last]=await Promise.all([statusReader(env),readBet365MultisportMirrorIndex(env,sport),lastRunFor(env,key)]);const events=Array.isArray(index?.events)?index.events:[];return json({ok:Boolean(status?.ok),mode:`BET365_${sport.toUpperCase().replace('-','_')}_PREMATCH_RAW_MIRROR`,bookmaker:'Bet365',sport,pickGenerationEnabled:false,autoSchedule:{enabled:true,intervalMinutes:PREMATCH_AUTO_INTERVAL_MS/60000,lastRunAt:last?new Date(last).toISOString():null},updatedAt:status?.at||index?.updatedAt||null,eventsTracked:events.length,lastCycle:status||null});}
async function esportsPrematchHealthResponse(env){return prematchHealth(env,'esports',readBet365EsportsPrematchMirrorStatus,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY);}
async function tableTennisPrematchHealthResponse(env){return prematchHealth(env,'table-tennis',readBet365TableTennisPrematchMirrorStatus,TT_PREMATCH_AUTO_LAST_RUN_KEY);}
async function probe(request,env,runner,maxLimit=50){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);const url=new URL(request.url),rawLimit=text(url.searchParams.get('limit')),rawHours=text(url.searchParams.get('horizonHours')),limit=rawLimit?Number(rawLimit):20,horizonHours=rawHours?Number(rawHours):24;if(rawLimit&&(!Number.isFinite(limit)||limit<1||limit>maxLimit))return json({ok:false,error:`limit_must_be_1_to_${maxLimit}`},400);if(rawHours&&(!Number.isFinite(horizonHours)||horizonHours<1||horizonHours>48))return json({ok:false,error:'horizonHours_must_be_1_to_48'},400);try{const result=await runner(env,{limit,horizonHours});return json(result,result?.ok?200:424);}catch(error){return json({ok:false,error:text(error?.message||error)||'prematch_probe_failed'},424);}}
async function esportsPrematchProbeResponse(request,env){return probe(request,env,runBet365EsportsPrematchMirror,50);}
async function tableTennisPrematchProbeResponse(request,env){return probe(request,env,runBet365TableTennisPrematchMirror,40);}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/bet365-esports-prematch')return esportsPrematchHealthResponse(env);if(path==='/health/bet365-table-tennis-prematch')return tableTennisPrematchHealthResponse(env);if(path==='/api/admin/bet365-esports/prematch-probe')return esportsPrematchProbeResponse(request,env);if(path==='/api/admin/bet365-table-tennis/prematch-probe')return tableTennisPrematchProbeResponse(request,env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx),nowMs=Number(controller?.scheduledTime||Date.now()),esports=runScheduledEsportsPrematchMirror(env,nowMs),tableTennis=runScheduledTableTennisPrematchMirror(env,nowMs);
    const combined=Promise.allSettled([Promise.resolve(base),Promise.resolve(esports),Promise.resolve(tableTennis)]);
    if(ctx?.waitUntil)ctx.waitUntil(combined);
    return combined;
  }
};

export{PREMATCH_AUTO_LAST_RUN_KEY,ESPORTS_PREMATCH_AUTO_LAST_RUN_KEY,TT_PREMATCH_AUTO_LAST_RUN_KEY,PREMATCH_AUTO_INTERVAL_MS,tokenFrom,adminAuthorized,lastAutoPrematchRun,markAutoPrematchRun,runScheduledEsportsPrematchMirror,runScheduledTableTennisPrematchMirror,esportsPrematchHealthResponse,tableTennisPrematchHealthResponse,esportsPrematchProbeResponse,tableTennisPrematchProbeResponse};
