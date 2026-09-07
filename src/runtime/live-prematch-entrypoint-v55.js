import runtime from './live-prematch-entrypoint-v54.js';
import {runBet365EsportsPrematchMirror,readBet365EsportsPrematchMirrorStatus} from '../operations/bet365-esports-prematch-mirror.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();
function tokenFrom(request){const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&tokenFrom(request)===expected;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function esportsPrematchHealthResponse(env){const [status,index]=await Promise.all([readBet365EsportsPrematchMirrorStatus(env),readBet365MultisportMirrorIndex(env,'esports')]);const events=Array.isArray(index?.events)?index.events:[];return json({ok:Boolean(status?.ok),mode:'BET365_ESPORTS_PREMATCH_RAW_MIRROR',bookmaker:'Bet365',sport:'esports',pickGenerationEnabled:false,updatedAt:status?.at||index?.updatedAt||null,eventsTracked:events.length,lastCycle:status||null});}
async function esportsPrematchProbeResponse(request,env){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);const url=new URL(request.url),rawLimit=text(url.searchParams.get('limit')),rawHours=text(url.searchParams.get('horizonHours')),limit=rawLimit?Number(rawLimit):30,horizonHours=rawHours?Number(rawHours):24;if(rawLimit&&(!Number.isFinite(limit)||limit<1||limit>50))return json({ok:false,error:'limit_must_be_1_to_50'},400);if(rawHours&&(!Number.isFinite(horizonHours)||horizonHours<1||horizonHours>48))return json({ok:false,error:'horizonHours_must_be_1_to_48'},400);try{const result=await runBet365EsportsPrematchMirror(env,{limit,horizonHours});return json(result,result?.ok?200:424);}catch(error){return json({ok:false,error:text(error?.message||error)||'esports_prematch_probe_failed'},424);}}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/bet365-esports-prematch')return esportsPrematchHealthResponse(env);if(path==='/api/admin/bet365-esports/prematch-probe')return esportsPrematchProbeResponse(request,env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};

export{tokenFrom,adminAuthorized,esportsPrematchHealthResponse,esportsPrematchProbeResponse};
