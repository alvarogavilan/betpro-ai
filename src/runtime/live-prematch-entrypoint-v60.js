import runtime from './live-prematch-entrypoint-v59.js';
import {runBet365EsportsLiveMirror,readBet365EsportsLiveMirrorStatus} from '../operations/bet365-esports-live-mirror.js';
import {runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus} from '../operations/bet365-table-tennis-live-mirror.js';
import {runBet365PriorityLiveMirror} from '../operations/bet365-priority-live-mirror.js';
import {runBet365GenericLiveSportRotation,readBet365GenericLiveSportRotationStatus,readBet365GenericLiveMarketInventory} from '../operations/bet365-generic-live-sport-rotation.js';
import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
const text=value=>String(value??'').trim();
const truthy=value=>['1','true','yes','on','enabled'].includes(text(value).toLowerCase());
function safeSport(value){const sport=text(value).toLowerCase();return/^[a-z0-9_-]{2,64}$/.test(sport)?sport:null;}
function snapshotAgeSec(capturedAt,nowMs=Date.now()){const ts=Date.parse(capturedAt||'');return Number.isFinite(ts)?Math.max(0,Math.floor((nowMs-ts)/1000)):null;}
function rapidLiveCadence(env={},nowMs=Date.now()){
  if(truthy(env?.BETPRO_ODDS_API_IO_REALTIME_PAID_ENABLED))return{mode:'PAID_REALTIME',priorityCombined:false,esports:true,tableTennis:true,rotatingSport:true};
  const minute=new Date(Number(nowMs)).getUTCMinutes();
  return{
    mode:'FREE_QUOTA_COMBINED_PRIORITY_V2',
    priorityCombined:minute%10===0,
    esports:false,
    tableTennis:false,
    rotatingSport:minute===45
  };
}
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
  return json({ok:true,mode:'BET365_RAPID_SPORTS_LIVE_PLUS_ROTATING_MULTISPORT',generatedAt:new Date().toISOString(),cadence:rapidLiveCadence(env),esports:{status:esStatus,eventsTracked:Array.isArray(esIndex?.events)?esIndex.events.length:0},tableTennis:{status:ttStatus,eventsTracked:Array.isArray(ttIndex?.events)?ttIndex.events.length:0},additionalSports:{mode:'QUOTA_AWARE_ROTATING_MULTISPORT',dynamicCatalog:true,lastRotation:rotatingStatus,marketInventory},safety:{bet365Only:true,noFabricatedOdds:true,humanReviewRequired:true,noAutoBetting:true,quotaConservationUnlessPaidRealtime:true,freeModeCombinedDiscovery:true}});
}
async function runRapidLiveMirrors(env,nowMs=Date.now()){
  const cadence=rapidLiveCadence(env,nowMs),tasks=[];
  if(cadence.priorityCombined)tasks.push(['priorityCombined',runBet365PriorityLiveMirror(env,{nowMs})]);
  if(cadence.esports)tasks.push(['esports',runBet365EsportsLiveMirror(env,{limit:10,nowMs})]);
  if(cadence.tableTennis)tasks.push(['tableTennis',runBet365TableTennisLiveMirror(env,{limit:10,nowMs})]);
  if(cadence.rotatingSport)tasks.push(['rotatingSport',runBet365GenericLiveSportRotation(env,{limit:10,nowMs})]);
  if(!tasks.length)return{cadence,skipped:true,reason:'FREE_QUOTA_CADENCE_SLOT',priorityCombined:null,esports:null,tableTennis:null,rotatingSport:null};
  const settled=await Promise.allSettled(tasks.map(([,promise])=>promise)),out={cadence,skipped:false,priorityCombined:null,esports:null,tableTennis:null,rotatingSport:null};
  tasks.forEach(([name],index)=>{const row=settled[index];out[name]=row.status==='fulfilled'?row.value:{ok:false,error:String(row.reason||'unknown')};});
  return out;
}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-live-sports')return rapidLiveStatus(env).catch(error=>json({ok:false,error:String(error?.message||error)},500));if(path==='/api/public/bet365/live-snapshots')return publicBet365Snapshot(request,env).catch(error=>json({ok:false,error:String(error?.message||error)},500));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);if(String(controller?.cron||'')!=='* * * * *')return base;const mirrors=runRapidLiveMirrors(env,controller?.scheduledTime||Date.now()).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(Promise.resolve(base).catch(()=>null));ctx.waitUntil(mirrors);return;}return Promise.allSettled([base,mirrors]);}
};
export{rapidLiveStatus,runRapidLiveMirrors,rapidLiveCadence,publicBet365Snapshot,safeSport,snapshotAgeSec};
