import runtime from './live-prematch-entrypoint-v53.js';
import {runBet365EsportsLiveMirror,readBet365EsportsLiveMirrorStatus} from '../operations/bet365-esports-live-mirror.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();
function tokenFrom(request){const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&tokenFrom(request)===expected;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function esportsHealthResponse(env){const [status,index]=await Promise.all([readBet365EsportsLiveMirrorStatus(env),readBet365MultisportMirrorIndex(env,'esports')]);const events=Array.isArray(index?.events)?index.events:[];return json({ok:Boolean(status?.ok),mode:'BET365_ESPORTS_LIVE_RAW_MIRROR',bookmaker:'Bet365',sport:'esports',updatedAt:status?.at||index?.updatedAt||null,eventsTracked:events.length,lastCycle:status||null});}
async function esportsLiveProbeResponse(request,env){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);const url=new URL(request.url),raw=text(url.searchParams.get('limit')),limit=raw?Number(raw):10;if(raw&&(!Number.isFinite(limit)||limit<1||limit>20))return json({ok:false,error:'limit_must_be_1_to_20'},400);try{const result=await runBet365EsportsLiveMirror(env,{limit});return json(result,result?.ok?200:424);}catch(error){return json({ok:false,error:text(error?.message||error)||'esports_live_probe_failed'},424);}}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/bet365-esports-live')return esportsHealthResponse(env);if(path==='/api/admin/bet365-esports/live-probe')return esportsLiveProbeResponse(request,env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};

export{tokenFrom,adminAuthorized,esportsHealthResponse,esportsLiveProbeResponse};
