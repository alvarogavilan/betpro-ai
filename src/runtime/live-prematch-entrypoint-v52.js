import runtime from './live-prematch-entrypoint-v51.js';
import { LIVE_CRON } from './live-prematch-schedule-v50.js';
import { getPrivateWarehouseCoverage } from '../intelligence/private-football-warehouse.js';
import { scanLatestBet365PlayerProps, LATEST_KEY as PLAYER_PROP_LATEST_KEY } from '../intelligence/bet365-live-player-prop-scanner.js';
import { runVerifiedLiveRadarScan } from '../operations/live-radar-verified-scan.js';
import { sendPrivateLiveNearMissTelegram } from './live-candidate-private-telegram.js';
import { sendCeoLiveCandidateGatedPreview } from '../operations/ceo-live-candidate-gated-preview-v3.js';
import { withPrivateReviewTelegramEnv } from '../operations/private-telegram-bootstrap.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const FAST_LIVE_CRON='* * * * *';
const FAST_LIVE_STATUS_KEY='betpro:live:fast-minute:last:v1';
const FULL_LIVE_MINUTES=new Set([10,25,40,55]);

function text(value){return String(value??'').trim();}
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function bounded(value,fallback,min,max){const parsed=Math.floor(Number(value));return Number.isFinite(parsed)?Math.max(min,Math.min(max,parsed)):fallback;}
function scheduledTime(controller={}){const value=Number(controller?.scheduledTime);return Number.isFinite(value)?value:Date.now();}
function fullLiveMinute(nowMs=Date.now()){return FULL_LIVE_MINUTES.has(new Date(nowMs).getUTCMinutes());}
async function readJson(kv,key){if(!kv?.get)return null;try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(kv,key,value,ttl=1800){if(!kv?.put)return false;try{await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});return true;}catch{return false;}}
function datasetSummary(coverage={}){const datasets=coverage?.datasets&&typeof coverage.datasets==='object'?coverage.datasets:{};return Object.fromEntries(Object.entries(datasets).map(([name,value])=>[name,{count:Number(value?.count??coverage?.counts?.[name]??0)||0,lastUpdatedAt:value?.lastUpdatedAt||null,season:value?.season||null,competitionId:value?.competitionId||null,teams:Number(value?.teams)||0,players:Number(value?.players)||0,events:Number(value?.events)||0,lineups:Number(value?.lineups)||0,statistics:Number(value?.statistics)||0}]));}
async function warehouseCoverageResponse(env){const coverage=await getPrivateWarehouseCoverage(env);return new Response(JSON.stringify({ok:coverage?.available!==false,model:coverage?.model||'private-football-warehouse-v1',private:true,claim:'MEASURED_INTERNAL_COVERAGE_ONLY',largestDatabaseClaim:false,historyTargetSeasons:5,historyPolicy:'ALL_AVAILABLE_WITH_RECENT_5_PRIORITY',minorLeaguePriority:true,updatedAt:coverage?.updatedAt||null,counts:coverage?.counts||{},datasets:datasetSummary(coverage)}),{status:200,headers:JSON_HEADERS});}
async function playerPropStatusResponse(env){const latest=await readJson(store(env),PLAYER_PROP_LATEST_KEY);return new Response(JSON.stringify({ok:true,bookmakerPolicy:'BET365_ONLY',automaticBetting:false,humanReviewRequired:true,liveRefreshTargetSeconds:60,latest:latest||null}),{status:200,headers:JSON_HEADERS});}
async function fastLiveStatusResponse(env){const latest=await readJson(store(env),FAST_LIVE_STATUS_KEY);return new Response(JSON.stringify({ok:true,mode:'FAST_LIVE_60S',bookmakerPolicy:'BET365_ONLY',fullCycleMinutes:[10,25,40,55],latest:latest||null}),{status:200,headers:JSON_HEADERS});}
function compactEvent(event={}){return{fixtureId:event.fixtureId??null,competition:text(event.competition||event?.league?.name)||null,homeTeam:text(event.homeTeam)||null,awayTeam:text(event.awayTeam)||null,status:text(event.status)||null,minute:Number.isFinite(Number(event.minute))?Number(event.minute):null,scoreline:text(event.scoreline)||null,signals:Number(event?.radar?.signalCount||0),recommendedMarkets:Array.isArray(event?.radar?.recommendedMarkets)?event.radar.recommendedMarkets.length:0,bet365VerifiedMarkets:Array.isArray(event?.radar?.verifiedMarkets)?event.radar.verifiedMarkets.length:0,blocker:text(event?.radar?.marketCoverage?.blocker)||null};}
async function persistFastStatus(env,result,notifications,nowMs){const kv=store(env);if(!kv?.put)return false;const events=(Array.isArray(result?.events)?result.events:[]).slice(0,20).map(compactEvent);const record={schemaVersion:'betpro-fast-live-status-v1',observedAt:new Date(nowMs).toISOString(),mode:result?.mode||null,liveFixturesReceived:Number(result?.liveFixturesReceived??events.length)||0,eventsAnalyzed:Number(result?.eventsAnalyzed??events.length)||0,actionableEvents:Number(result?.actionableEvents||0),picksReady:Number(result?.picksReady||0),marketBlocker:result?.marketCoverage?.blocker||null,bet365:{payloadFixtures:Number(result?.bet365Verification?.payloadFixturesReceived||0),candidateFixtures:Number(result?.bet365Verification?.candidateFixtures||0),verifiedFixtures:Number(result?.bet365Verification?.verifiedFixtures||0),providerError:result?.bet365Verification?.automaticFeed?.error||null,deferredForPriority:result?.bet365Verification?.automaticFeed?.deferredForPriority===true},events,notifications,policy:{fastIntervalSeconds:60,bet365QueriesPerFastCycle:1,statisticsRecoveryPerFastCycle:1,historicalContextPerFastCycle:1,backfillOnFastCycle:false,humanReviewRequired:true,automaticBetting:false}};return writeJson(kv,FAST_LIVE_STATUS_KEY,record,1800);}
function schedulePlayerPropsAfterLive({cycle,controller,env,ctx,scan=scanLatestBet365PlayerProps}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>scan(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}

export async function runFastLiveMinuteCycle({controller,env,ctx,scan=runVerifiedLiveRadarScan,notifyNearMiss=sendPrivateLiveNearMissTelegram,notifyCandidate=sendCeoLiveCandidateGatedPreview,scanPlayerProps=scanLatestBet365PlayerProps}={}){
  const nowMs=scheduledTime(controller);
  if(fullLiveMinute(nowMs))return{ok:true,skipped:true,reason:'FULL_LIVE_CYCLE_OWNS_THIS_MINUTE',observedAt:new Date(nowMs).toISOString()};
  const privateEnv=await withPrivateReviewTelegramEnv(env);
  const result=await scan(privateEnv,{nowMs,scanLimit:bounded(env.BETPRO_LIVE_FAST_SCAN_LIMIT,12,1,20),bet365QueryLimit:bounded(env.BETPRO_LIVE_FAST_BET365_QUERY_LIMIT,1,1,2),historicalContextLimit:1,emptyStatisticsAttempts:1,statisticsRecoveryLimit:1});
  const settled=await Promise.allSettled([
    notifyNearMiss(privateEnv,{nowMs}),
    notifyCandidate(privateEnv,{nowMs}),
    scanPlayerProps(privateEnv,{nowMs})
  ]);
  const notifications={nearMiss:settled[0]?.status==='fulfilled'?settled[0].value:{ok:false,error:text(settled[0]?.reason?.message||settled[0]?.reason)},candidate:settled[1]?.status==='fulfilled'?settled[1].value:{ok:false,error:text(settled[1]?.reason?.message||settled[1]?.reason)},playerProps:settled[2]?.status==='fulfilled'?settled[2].value:{ok:false,error:text(settled[2]?.reason?.message||settled[2]?.reason)}};
  await persistFastStatus(env,result,{nearMiss:{ok:notifications.nearMiss?.ok===true,skipped:notifications.nearMiss?.skipped===true,reason:notifications.nearMiss?.reason||null},candidate:{ok:notifications.candidate?.ok===true,skipped:notifications.candidate?.skipped===true,reason:notifications.candidate?.reason||null},playerProps:{ok:notifications.playerProps?.ok===true,skipped:notifications.playerProps?.skipped===true,reason:notifications.playerProps?.reason||null}},nowMs);
  return{ok:result?.ok!==false,mode:'FAST_LIVE_60S',liveFixturesReceived:Number(result?.liveFixturesReceived||0),actionableEvents:Number(result?.actionableEvents||0),picksReady:Number(result?.picksReady||0),marketBlocker:result?.marketCoverage?.blocker||null,notifications,safety:{backfillExecuted:false,humanReviewRequired:true,automaticBetting:false}};
}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/warehouse-coverage')return warehouseCoverageResponse(env);if(path==='/live/player-props-status')return playerPropStatusResponse(env);if(path==='/live/fast-status'||path==='/live/now')return fastLiveStatusResponse(env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){if(controller?.cron===FAST_LIVE_CRON)return runFastLiveMinuteCycle({controller,env,ctx});const cycle=runtime.scheduled(controller,env,ctx);schedulePlayerPropsAfterLive({cycle,controller,env,ctx});return cycle;}
};

export{FAST_LIVE_CRON,FAST_LIVE_STATUS_KEY,FULL_LIVE_MINUTES,fullLiveMinute,datasetSummary,warehouseCoverageResponse,playerPropStatusResponse,fastLiveStatusResponse,persistFastStatus,schedulePlayerPropsAfterLive};
