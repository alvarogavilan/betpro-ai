import runtime from './live-prematch-entrypoint-v52.js';
import { probeBet365WebSocketAccess, readBet365WebSocketCapability } from '../ingestion/odds-api-io-bet365-websocket-capability.js';
import { readBet365OpeningIndex, readBet365OpeningEvent } from '../ingestion/bet365-opening-market-ledger.js';
import { createBet365StreamTicket, openBet365WebSocketProxy, readBet365StreamStatus } from '../operations/bet365-websocket-proxy.js';
import { buildBet365CloneReadiness } from '../operations/bet365-clone-readiness.js';
import { discoverBet365MultisportCatalog, readBet365MultisportCatalog, readBet365MultisportCatalogStatus } from '../operations/bet365-multisport-catalog-discovery.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const text=value=>String(value??'').trim();
function tokenFrom(request){const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&tokenFrom(request)===expected;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

async function websocketCapabilityStatusResponse(env){const [latest,stream]=await Promise.all([readBet365WebSocketCapability(env),readBet365StreamStatus(env)]);return json({ok:true,mode:'BET365_WEBSOCKET_CAPABILITY_STATUS',bookmaker:'Bet365',sport:'football',streamingConfigured:Boolean(latest?.enabled),latest:latest||null,stream:stream||null,note:'Capability only. BET365_CLONE_READY requires real stream coverage plus raw REST parity.'});}
async function websocketCapabilityProbeResponse(request,env){
  if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  const url=new URL(request.url),requestedMarkets=text(url.searchParams.get('markets')),markets=requestedMarkets?requestedMarkets.split(',').map(text).filter(Boolean):undefined;if(markets&&markets.length>20)return json({ok:false,error:'max_20_markets'},400);
  const status=text(url.searchParams.get('status'))||'prematch';if(!['prematch','live'].includes(status))return json({ok:false,error:'status_must_be_prematch_or_live'},400);
  try{const result=await probeBet365WebSocketAccess(env,{markets,status,timeoutMs:4500});return json(result,result?.enabled?200:424);}catch(error){return json({ok:false,enabled:false,error:text(error?.message||error)||'websocket_probe_failed'},424);}
}
async function openingMarketHealthResponse(env){const index=await readBet365OpeningIndex(env),events=Array.isArray(index?.events)?index.events:[],recentlyNew=events.filter(row=>(Number(row?.newMarkets)||0)>0),recentlyChanged=events.filter(row=>(Number(row?.changedMarkets)||0)>0);return json({ok:true,mode:'BET365_OPENING_MARKET_LEDGER',bookmaker:'Bet365',sport:'football',updatedAt:index?.updatedAt||null,eventsTracked:events.length,eventsWithNewMarkets:recentlyNew.length,eventsWithChangedMarkets:recentlyChanged.length,newest:events.slice(0,25)});}
async function openingMarketEventResponse(request,env){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);const url=new URL(request.url),eventId=text(url.searchParams.get('eventId'));if(!eventId)return json({ok:false,error:'eventId_required'},400);const event=await readBet365OpeningEvent(env,eventId);return json({ok:Boolean(event),event:event||null},event?200:404);}
async function cloneReadinessResponse(env){const result=await buildBet365CloneReadiness(env);return json(result,result.cloneReady?200:424);}
async function multisportCatalogHealthResponse(env){const [status,catalog]=await Promise.all([readBet365MultisportCatalogStatus(env),readBet365MultisportCatalog(env)]);const sports=Array.isArray(catalog?.sports)?catalog.sports:[];return json({ok:Boolean(status?.ok),mode:'BET365_MULTISPORT_CATALOG',bookmaker:'Bet365',updatedAt:catalog?.updatedAt||status?.at||null,sportsDiscovered:sports.length,bet365Observed:sports.filter(row=>row?.bet365Coverage==='OBSERVED').length,coverageSemantics:catalog?.coverageSemantics||'PROVIDER_DISCOVERY_DOES_NOT_PROVE_BET365',sports});}
async function multisportCatalogDiscoverResponse(request,env){if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);try{const result=await discoverBet365MultisportCatalog(env);return json(result,result?.ok?200:424);}catch(error){return json({ok:false,error:text(error?.message||error)||'multisport_catalog_discovery_failed'},424);}}

export default {
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/bet365-clone')return cloneReadinessResponse(env);if(path==='/health/bet365-websocket')return websocketCapabilityStatusResponse(env);if(path==='/health/bet365-openings')return openingMarketHealthResponse(env);if(path==='/health/bet365-multisport-catalog')return multisportCatalogHealthResponse(env);if(path==='/api/admin/bet365-multisport/discover')return multisportCatalogDiscoverResponse(request,env);if(path==='/api/admin/bet365-websocket/probe')return websocketCapabilityProbeResponse(request,env);if(path==='/api/admin/bet365-websocket/ticket')return createBet365StreamTicket(request,env);if(path==='/api/bet365-websocket/stream')return openBet365WebSocketProxy(request,env,ctx);if(path==='/api/admin/bet365-openings/event')return openingMarketEventResponse(request,env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};

export {tokenFrom,adminAuthorized,websocketCapabilityStatusResponse,websocketCapabilityProbeResponse,openingMarketHealthResponse,openingMarketEventResponse,cloneReadinessResponse,multisportCatalogHealthResponse,multisportCatalogDiscoverResponse};
