import runtime from './live-prematch-entrypoint-v59.js';
import {runBet365EsportsLiveMirror,readBet365EsportsLiveMirrorStatus} from '../operations/bet365-esports-live-mirror.js';
import {runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus} from '../operations/bet365-table-tennis-live-mirror.js';
import {runBet365GenericLiveSportRotation,readBet365GenericLiveSportRotationStatus,readBet365GenericLiveMarketInventory} from '../operations/bet365-generic-live-sport-rotation.js';
import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
const text=value=>String(value??'').trim();
function safeSport(value){const sport=text(value).toLowerCase();return/^[a-z0-9_-]{2,64}$/.test(sport)?sport:null;}
function snapshotAgeSec(capturedAt,nowMs=Date.now()){const ts=Date.parse(capturedAt||'');return Number.isFinite(ts)?Math.max(0,Math.floor((nowMs-ts)/1000)):null;}
async function publicBet365Snapshot(request,env){
  const url=new URL(request.url),sport=safeSport(url.searchParams.get('sport')),eventId=text(url.searchParams.get('eventId'));
  if(!sport)return json({ok:false,error:'sport_required',example:'/api/public/bet365/live-snapshots?sport=tennis'},400);
  if(eventId){
    const event=await readBet365MultisportMirrorEvent(env,sport,eventId).catch(()=>null);
    if(!event)return json({ok:false,error:'event_not_found',sport,eventId,providerCalls:0},404);
    const ageSec=snapshotAgeSec(event.capturedAt);
    return json({ok:true,source:'BETPRO_KV_BET365_MIRROR',providerCalls:0,sport,eventId,ageSec,liveFresh:ageSec!==null&&ageSec<=60,event});
  }
  const index=await readBet365MultisportMirrorIndex(env,sport).catch(()=>null),events=Array.isArray(index?.events)?index.events.slice(0,25):[];
  return json({ok:true,source:'BETPRO_KV_BET365_MIRROR',providerCalls:0,sport,updatedAt:index?.updatedAt||null,eventCount:events.length,events});
}
async function rapidLiveStatus(env){
  const [esStatus,ttStatus,esIndex,ttIndex,rotatingStatus,marketInventory]=await Promise.all([
    readBet365EsportsLiveMirrorStatus(env).catch(()=>null),
    readBet365TableTennisLiveMirrorStatus(env).catch(()=>null),
    readBet365MultisportMirrorIndex(env,'esports').catch(()=>null),
    readBet365MultisportMirrorIndex(env,'table-tennis').catch(()=>null),
    readBet365GenericLiveSportRotationStatus(env).catch(()=>null),
    readBet365GenericLiveMarketInventory(env).catch(()=>null)
  ]);
  return json({ok:true,mode:'BET365_RAPID_SPORTS_LIVE_PLUS_ROTATING_MULTISPORT',generatedAt:new Date().toISOString(),esports:{status:esStatus,eventsTracked:Array.isArray(esIndex?.events)?esIndex.events.length:0},tableTennis:{status:ttStatus,eventsTracked:Array.isArray(ttIndex?.events)?ttIndex.events.length:0},additionalSports:{mode:'ONE_AVAILABLE_BET365_SPORT_PER_MINUTE',dynamicCatalog:true,lastRotation:rotatingStatus,marketInventory},safety:{bet365Only:true,noFabricatedOdds:true,humanReviewRequired:true,noAutoBetting:true}});
}
async function runRapidLiveMirrors(env,nowMs=Date.now()){
  const results=await Promise.allSettled([
    runBet365EsportsLiveMirror(env,{limit:10,nowMs}),
    runBet365TableTennisLiveMirror(env,{limit:10,nowMs}),
    runBet365GenericLiveSportRotation(env,{limit:10,nowMs})
  ]);
  return {
    esports:results[0].status==='fulfilled'?results[0].value:{ok:false,error:String(results[0].reason||'unknown')},
    tableTennis:results[1].status==='fulfilled'?results[1].value:{ok:false,error:String(results[1].reason||'unknown')},
    rotatingSport:results[2].status==='fulfilled'?results[2].value:{ok:false,error:String(results[2].reason||'unknown')}
  };
}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-live-sports')return rapidLiveStatus(env).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/api/public/bet365/live-snapshots')return publicBet365Snapshot(request,env).catch(error=>json({ok:false,error:String(error?.message||error)},500));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);if(String(controller?.cron||'')!=='* * * * *')return base;const mirrors=runRapidLiveMirrors(env).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(Promise.resolve(base).catch(()=>null));ctx.waitUntil(mirrors);return;}return Promise.allSettled([base,mirrors]);}
};
export{rapidLiveStatus,runRapidLiveMirrors,publicBet365Snapshot,safeSport,snapshotAgeSec};
