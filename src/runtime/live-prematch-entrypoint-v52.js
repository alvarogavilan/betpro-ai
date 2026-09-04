import runtime from './live-prematch-entrypoint-v51.js';
import { FAST_LIVE_CRON, LIVE_CRON, SETTLEMENT_CRON } from './live-prematch-schedule-v50.js';
import { getPrivateWarehouseCoverage } from '../intelligence/private-football-warehouse.js';
import { scanLatestBet365PlayerProps, LATEST_KEY as PLAYER_PROP_LATEST_KEY } from '../intelligence/bet365-live-player-prop-scanner.js';
import { runFastLiveCycle, readFastLiveStatus, FAST_LIVE_STATUS_KEY } from './live-fast-cycle-v53.js';
import { runPrivateFootballDailyRefresh, getPrivateFootballDailyRefreshState } from '../intelligence/private-football-daily-refresh-v3.js';
import { runPrivateWarehouseBackfillStep, getPrivateWarehouseBackfillState } from '../intelligence/private-football-warehouse-backfill.js';
import { runPrivateVenueAltitudeBackfillStep } from '../intelligence/private-venue-altitude-backfill.js';
import { runPrivateFixtureWeatherBackfillStep } from '../intelligence/private-fixture-weather-backfill.js';
import { runPrivateTeamSeasonStatisticsBackfillStep } from '../intelligence/private-team-season-statistics-backfill.js';
import { runLegacyManualLiveSettlementReconciliation } from '../operations/legacy-manual-live-settlement-reconciler.js';
import { liveAuditResponse, summarizeGovernedLiveAudit, writeLiveAuditRecord } from '../operations/live-daily-audit-ledger.js';
import { settlementOperationalStatusResponse } from '../operations/settlement-operational-status.js';
import { settleLiveObservations, liveLearningStatusResponse } from '../operations/live-observation-learning.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function readJson(kv,key){if(!kv?.get)return null;try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function datasetSummary(coverage={}){const datasets=coverage?.datasets&&typeof coverage.datasets==='object'?coverage.datasets:{};return Object.fromEntries(Object.entries(datasets).map(([name,value])=>[name,{count:Number(value?.count??coverage?.counts?.[name]??0)||0,lastUpdatedAt:value?.lastUpdatedAt||null,season:value?.season||null,competitionId:value?.competitionId||null,teams:Number(value?.teams)||0,players:Number(value?.players)||0,events:Number(value?.events)||0,lineups:Number(value?.lineups)||0,statistics:Number(value?.statistics)||0}]));}
function completionSummary(backfill={}){const total=Math.max(0,Number(backfill?.totalTargets)||0),completed=Math.max(0,Number(backfill?.completedTargets)||0),remaining=Math.max(0,Number(backfill?.remainingTargets??(total-completed))||0),pending=backfill?.pending&&typeof backfill.pending==='object'?backfill.pending:null,pendingQueues=(Number(pending?.detail)||0)+(Number(pending?.player)||0)+(Number(pending?.team)||0),pendingWork=Math.max(0,Number(backfill?.pendingWork??(remaining+pendingQueues))||0),version=Number(backfill?.version)||null,auditRaw=backfill?.coverageAudit&&typeof backfill.coverageAudit==='object'?backfill.coverageAudit:null,coverageAudit=auditRaw?{model:auditRaw.model||null,totalTargets:Math.max(0,Number(auditRaw.totalTargets)||0),auditedTargets:Math.max(0,Number(auditRaw.auditedTargets)||0),partitionsPresent:Math.max(0,Number(auditRaw.partitionsPresent)||0),missingPartitions:Math.max(0,Number(auditRaw.missingPartitions)||0),fixtureRows:Math.max(0,Number(auditRaw.fixtureRows)||0),completionPct:Math.max(0,Number(auditRaw.completionPct)||0),measurementComplete:auditRaw.measurementComplete===true,passes:Math.max(0,Number(auditRaw.passes)||0),lastRunAt:auditRaw.lastRunAt||null,lastCompleteAt:auditRaw.lastCompleteAt||null}:null,auditReady=version!==null&&version>=5?coverageAudit?.measurementComplete===true:true,complete=total>0&&completed>=total&&remaining===0&&pendingWork===0&&auditReady;return{model:backfill?.model||'private-football-warehouse-backfill-v5',version,totalTargets:total,completedTargets:completed,remainingTargets:remaining,pendingWork,knownCompletedWork:Object.values(backfill?.completed&&typeof backfill.completed==='object'?backfill.completed:{}).reduce((sum,value)=>sum+Math.max(0,Number(value)||0),0),failedAttempts:Math.max(0,Number(backfill?.failedAttempts??backfill?.failedTargets)||0),completionPct:total>0?Math.round((completed/total)*10000)/100:null,cursor:Math.max(0,Number(backfill?.cursor)||0),pending,completed:backfill?.completed||null,coverageAudit,requestsExecuted:Math.max(0,Number(backfill?.requestsExecuted)||0),lastRunAt:backfill?.lastRunAt||null,completedAt:complete?(backfill?.completedAt||null):null,lastError:backfill?.lastError||null,lastFailure:backfill?.lastFailure||null,complete};}
async function warehouseCoverageResponse(env){const [coverage,dailyRefresh,backfill]=await Promise.all([getPrivateWarehouseCoverage(env),getPrivateFootballDailyRefreshState(env),getPrivateWarehouseBackfillState(env)]),historicalBackfill=completionSummary(backfill);return new Response(JSON.stringify({ok:coverage?.available!==false,model:coverage?.model||'private-football-warehouse-v1',private:true,claim:'MEASURED_INTERNAL_COVERAGE_ONLY',largestDatabaseClaim:false,historyTargetSeasons:10,historyPolicy:'ALL_AVAILABLE_WITH_RECENT_10_PRIORITY',maxAnalyticalFixturesPerTeam:2500,analyticalWindows:[10,25,50,100,250,500,1000,'full'],headToHeadPolicy:'ALL_AVAILABLE_WITH_FIRST_HALF_SPLITS',minorLeaguePolicy:'GLOBAL_BREADTH_NO_TOP_LEAGUE_MONOPOLY',historicalBackfill,measuredGlobal:historicalBackfill.coverageAudit,countSemantics:'LEGACY_MAX_PARTITION_USE_MEASURED_GLOBAL_FIXTURE_ROWS',currentSeasonRefresh:dailyRefresh||null,updatedAt:coverage?.updatedAt||null,counts:coverage?.counts||{},datasets:datasetSummary(coverage)}),{status:200,headers:JSON_HEADERS});}
async function playerPropStatusResponse(env){const latest=await readJson(store(env),PLAYER_PROP_LATEST_KEY);return new Response(JSON.stringify({ok:true,bookmakerPolicy:'BET365_ONLY',automaticBetting:false,humanReviewRequired:true,liveRefreshTargetSeconds:60,latest:latest||null}),{status:200,headers:JSON_HEADERS});}
async function fastLiveStatusResponse(env){const latest=await readFastLiveStatus(env);return new Response(JSON.stringify({ok:true,mode:'FAST_LIVE_60S_GLOBAL_ROTATION',bookmakerPolicy:'BET365_ONLY',latest:latest||null}),{status:200,headers:JSON_HEADERS});}
function scheduledTime(controller={}){const value=Number(controller?.scheduledTime);return Number.isFinite(value)?value:Date.now();}
function flag(value){return value===true||String(value??'').trim().toLowerCase()==='true';}
function idleWarehouseBudget(env={}){const value=Math.floor(Number(env.BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_MAX_REQUESTS||8));return Number.isFinite(value)?Math.max(1,Math.min(8,value)):8;}
function quotelessWarehouseBudget(env={}){const value=Math.floor(Number(env.BETPRO_PRIVATE_WAREHOUSE_QUOTELESS_FAST_MAX_REQUESTS||2));return Number.isFinite(value)?Math.max(0,Math.min(2,value)):2;}
function fastCycleHasNoLive(result={}){const universe=Number(result?.universe?.count),received=Number(result?.scan?.liveFixturesReceived);return result?.ok===true&&result?.skipped!==true&&Number.isFinite(universe)&&Number.isFinite(received)&&universe===0&&received===0;}
function fastCycleWarehouseBudget(result={},env={}){if(result?.ok!==true||result?.skipped===true)return 0;if(fastCycleHasNoLive(result))return idleWarehouseBudget(env);const received=Number(result?.scan?.liveFixturesReceived),actionable=Number(result?.scan?.actionableEvents),bet365Payloads=Number(result?.scan?.bet365PayloadFixtures);if(Number.isFinite(received)&&received>0&&actionable===0&&bet365Payloads===0)return quotelessWarehouseBudget(env);return 0;}
function scheduleIdleWarehouseAfterFast({cycle,controller,env,ctx,backfill=runPrivateWarehouseBackfillStep}={}){if(controller?.cron!==FAST_LIVE_CRON||!ctx?.waitUntil||!flag(env?.BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_ENABLED))return false;const work=Promise.resolve(cycle).then(result=>{const maxRequests=fastCycleWarehouseBudget(result,env);return maxRequests>0?backfill(env,{nowMs:scheduledTime(controller),maxRequests,coverageAuditBatch:50}):{ok:true,skipped:true,reason:'LIVE_CAPACITY_RESERVED'};}).catch(()=>undefined);ctx.waitUntil(work);return true;}
function schedulePlayerPropsAfterLive({cycle,controller,env,ctx,scan=scanLatestBet365PlayerProps}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>scan(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
function scheduleDailyWarehouseRefreshAfterLive({cycle,controller,env,ctx,refresh=runPrivateFootballDailyRefresh}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>refresh(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
// Real venue metadata + altitude/pressure context: a small, independently-budgeted lane (never
// competes with the main historical backfill's own request budget) that looks up venues already
// discovered from ingested fixtures, fetches their real API-Football venue record, and -- since
// that endpoint is not confirmed to carry coordinates -- geocodes the venue's real city via a
// free keyless API and looks up real elevation, feeding it into the existing
// private-stadium-context.js altitude/pressure model. Same post-LIVE-cycle scheduling pattern as
// the daily warehouse refresh just above.
function scheduleVenueAltitudeBackfillAfterLive({cycle,controller,env,ctx,backfill=runPrivateVenueAltitudeBackfillStep}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>backfill(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
// Real per-fixture weather context: same independently-budgeted, post-LIVE-cycle background
// scheduling pattern as the venue/altitude lane just above -- never a blocking per-candidate
// call inside the LIVE scan/consensus/dossier loop itself. Reuses the real venue coordinates
// that lane already resolves; a fixture whose venue has no coordinates yet is simply skipped
// (no request spent) until a later cycle, never fabricated.
function scheduleFixtureWeatherBackfillAfterLive({cycle,controller,env,ctx,backfill=runPrivateFixtureWeatherBackfillStep}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>backfill(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
// Real per-team-season official aggregates (API-Football's /teams/statistics): same
// independently-budgeted, post-LIVE-cycle background scheduling pattern as the venue/altitude
// and fixture-weather lanes just above -- never a blocking per-candidate call inside the LIVE
// scan/consensus/dossier loop itself. Deliberately the smallest budget of the three (see
// DEFAULT_MAX_REQUESTS_PER_CYCLE's own comment in private-team-season-statistics-backfill.js):
// this is a brand-new call site added the same day API-Football's real daily quota was exhausted
// (issue #837), with no live-key verification of its real response shape from this sandbox.
function scheduleTeamSeasonStatisticsBackfillAfterLive({cycle,controller,env,ctx,backfill=runPrivateTeamSeasonStatisticsBackfillStep}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>backfill(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
function scheduleGovernedLiveAudit({cycle,controller,env,ctx}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const nowMs=scheduledTime(controller);const work=Promise.resolve(cycle).then(async()=>{const response=await runtime.fetch(new Request('https://internal.betpro/api/operations/pick-status'),env,ctx);if(!response?.ok)return null;const body=await response.json();return writeLiveAuditRecord(env,summarizeGovernedLiveAudit(body),nowMs);}).catch(()=>undefined);ctx.waitUntil(work);return true;}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/warehouse-coverage')return warehouseCoverageResponse(env);if(path==='/live/player-props-status')return playerPropStatusResponse(env);if(path==='/live/fast-status'||path==='/live/now')return fastLiveStatusResponse(env);if(path==='/live/audit-today')return liveAuditResponse(env);if(path==='/live/settlement-status')return settlementOperationalStatusResponse(env);if(path==='/live/learning-status')return liveLearningStatusResponse(env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    if(controller?.cron===FAST_LIVE_CRON){const cycle=runFastLiveCycle(env,{nowMs:scheduledTime(controller)});scheduleIdleWarehouseAfterFast({cycle,controller,env,ctx});return cycle;}
    if(controller?.cron===SETTLEMENT_CRON)return Promise.allSettled([runtime.scheduled(controller,env,ctx),runLegacyManualLiveSettlementReconciliation(env,{nowMs:scheduledTime(controller)}),settleLiveObservations(env,{nowMs:scheduledTime(controller)})]);
    const cycle=runtime.scheduled(controller,env,ctx);
    schedulePlayerPropsAfterLive({cycle,controller,env,ctx});
    scheduleDailyWarehouseRefreshAfterLive({cycle,controller,env,ctx});
    scheduleVenueAltitudeBackfillAfterLive({cycle,controller,env,ctx});
    scheduleFixtureWeatherBackfillAfterLive({cycle,controller,env,ctx});
    scheduleTeamSeasonStatisticsBackfillAfterLive({cycle,controller,env,ctx});
    scheduleGovernedLiveAudit({cycle,controller,env,ctx});
    return cycle;
  }
};

export{FAST_LIVE_CRON,FAST_LIVE_STATUS_KEY,datasetSummary,completionSummary,warehouseCoverageResponse,playerPropStatusResponse,fastLiveStatusResponse,flag,idleWarehouseBudget,quotelessWarehouseBudget,fastCycleHasNoLive,fastCycleWarehouseBudget,scheduleIdleWarehouseAfterFast,schedulePlayerPropsAfterLive,scheduleDailyWarehouseRefreshAfterLive,scheduleVenueAltitudeBackfillAfterLive,scheduleFixtureWeatherBackfillAfterLive,scheduleTeamSeasonStatisticsBackfillAfterLive,scheduleGovernedLiveAudit};
