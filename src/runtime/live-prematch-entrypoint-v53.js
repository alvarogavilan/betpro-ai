import runtime from './live-prematch-entrypoint-v52.js';
import { probeBet365WebSocketAccess, readBet365WebSocketCapability } from '../ingestion/odds-api-io-bet365-websocket-capability.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();

function tokenFrom(request){
  const direct=text(request?.headers?.get?.('x-admin-token'));
  if(direct)return direct;
  const auth=text(request?.headers?.get?.('authorization'));
  return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';
}
function adminAuthorized(request,env={}){
  const expected=text(env.BETPRO_ADMIN_TOKEN);
  return Boolean(expected)&&tokenFrom(request)===expected;
}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

async function websocketCapabilityStatusResponse(env){
  const latest=await readBet365WebSocketCapability(env);
  return json({
    ok:true,
    mode:'BET365_WEBSOCKET_CAPABILITY_STATUS',
    bookmaker:'Bet365',
    sport:'football',
    streamingConfigured:Boolean(latest?.enabled),
    latest:latest||null,
    note:'Capability only. BET365_CLONE_READY requires real stream coverage plus raw REST parity.'
  });
}

async function websocketCapabilityProbeResponse(request,env){
  if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);
  if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  const url=new URL(request.url);
  const requestedMarkets=text(url.searchParams.get('markets'));
  const markets=requestedMarkets?requestedMarkets.split(',').map(text).filter(Boolean):undefined;
  if(markets&&markets.length>20)return json({ok:false,error:'max_20_markets'},400);
  const status=text(url.searchParams.get('status'))||'prematch';
  if(!['prematch','live'].includes(status))return json({ok:false,error:'status_must_be_prematch_or_live'},400);
  try{
    const result=await probeBet365WebSocketAccess(env,{markets,status,timeoutMs:4500});
    return json(result,result?.enabled?200:424);
  }catch(error){
    return json({ok:false,enabled:false,error:text(error?.message||error)||'websocket_probe_failed'},424);
  }
}

export default {
  fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/bet365-websocket')return websocketCapabilityStatusResponse(env);
    if(path==='/api/admin/bet365-websocket/probe')return websocketCapabilityProbeResponse(request,env);
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};

export {tokenFrom,adminAuthorized,websocketCapabilityStatusResponse,websocketCapabilityProbeResponse};
