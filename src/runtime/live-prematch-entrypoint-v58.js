import runtime from './live-prematch-entrypoint-v57.js';
import {buildFullJornadaMarketRadar,readFullJornadaMarketRadarStatus} from '../operations/full-jornada-market-radar.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function fullJornadaResponse(env,url){const horizonHours=Math.max(1,Math.min(72,Number(url.searchParams.get('horizonHours'))||36)),maxEvents=Math.max(1,Math.min(200,Number(url.searchParams.get('maxEvents'))||100));const report=await buildFullJornadaMarketRadar(env,{horizonHours,maxEvents});return json({ok:true,...report});}
async function fullJornadaEventResponse(env,url){const eventId=String(url.searchParams.get('eventId')||'').trim();if(!eventId)return json({ok:false,error:'eventId_required'},400);const report=await buildFullJornadaMarketRadar(env,{horizonHours:72,maxEvents:200}),event=(report.events||[]).find(row=>String(row.eventId)===eventId)||null;return event?json({ok:true,mode:'FULL_EVENT_ALL_OBSERVED_MARKETS',generatedAt:report.generatedAt,event}):json({ok:false,error:'event_not_found_in_current_prematch_horizon'},404);}
async function fullJornadaStatusResponse(env){const status=await readFullJornadaMarketRadarStatus(env);return json({ok:Boolean(status),mode:'FULL_JORNADA_ALL_OBSERVED_MARKETS_STATUS',status});}
export default{
 fetch(request,env,ctx){const url=new URL(request.url),path=url.pathname;if(path==='/health/full-jornada-markets')return fullJornadaResponse(env,url).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/health/full-jornada-markets/event')return fullJornadaEventResponse(env,url).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/health/full-jornada-markets/status')return fullJornadaStatusResponse(env);return runtime.fetch(request,env,ctx);},
 scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx),radar=buildFullJornadaMarketRadar(env,{horizonHours:36,maxEvents:100}).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(Promise.resolve(base).catch(()=>null));ctx.waitUntil(radar);return;}return Promise.allSettled([base,radar]);}
};
export{fullJornadaResponse,fullJornadaEventResponse,fullJornadaStatusResponse};
