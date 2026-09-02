import runtime from './live-prematch-entrypoint-v51.js';
import { FAST_LIVE_CRON, LIVE_CRON, SETTLEMENT_CRON } from './live-prematch-schedule-v50.js';
import { getPrivateWarehouseCoverage } from '../intelligence/private-football-warehouse.js';
import { scanLatestBet365PlayerProps, LATEST_KEY as PLAYER_PROP_LATEST_KEY } from '../intelligence/bet365-live-player-prop-scanner.js';
import { runFastLiveCycle, readFastLiveStatus, FAST_LIVE_STATUS_KEY } from './live-fast-cycle-v53.js';
import { runPrivateFootballDailyRefresh, getPrivateFootballDailyRefreshState } from '../intelligence/private-football-daily-refresh-v3.js';
import { getPrivateWarehouseBackfillState } from '../intelligence/private-football-warehouse-backfill.js';
import { runLegacyManualLiveSettlementReconciliation } from '../operations/legacy-manual-live-settlement-reconciler.js';
import { liveAuditResponse, summarizeGovernedLiveAudit, writeLiveAuditRecord } from '../operations/live-daily-audit-ledger.js';
import { settlementOperationalStatusResponse } from '../operations/settlement-operational-status.js';
import { settleLiveObservations, liveLearningStatusResponse } from '../operations/live-observation-learning.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function readJson(kv,key){if(!kv?.get)return null;try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function datasetSummary(coverage={}){const datasets=coverage?.datasets&&typeof coverage.datasets==='object'?coverage.datasets:{};return Object.fromEntries(Object.entries(datasets).map(([name,value])=>[name,{count:Number(value?.count??coverage?.counts?.[name]??0)||0,lastUpdatedAt:value?.lastUpdatedAt||null,season:value?.season||null,competitionId:value?.competitionId||null,teams:Number(value?.teams)||0,players:Number(value?.players)||0,events:Number(value?.events)||0,lineups:Number(value?.lineups)||0,statistics:Number(value?.statistics)||0}]));}
function completionSummary(backfill={}){const total=Math.max(0,Number(backfill?.totalTargets)||0),completed=Math.max(0,Number(backfill?.completedTargets)||0),remaining=Math.max(0,Number(backfill?.remainingTargets??(total-completed))||0),pending=backfill?.pending&&typeof backfill.pending==='object'?backfill.pending:null,pendingQueues=(Number(pending?.detail)||0)+(Number(pending?.player)||0)+(Number(pending?.team)||0),pendingWork=Math.max(0,Number(backfill?.pendingWork??(remaining+pendingQueues))||0),complete=total>0&&completed>=total&&remaining===0&&pendingWork===0;return{model:backfill?.model||'private-football-warehouse-backfill-v5',version:Number(backfill?.version)||null,totalTargets:total,completedTargets:completed,remainingTargets:remaining,pendingWork,failedAttempts:Math.max(0,Number(backfill?.failedAttempts??backfill?.failedTargets)||0),completionPct:total>0?Math.round((completed/total)*10000)/100:null,cursor:Math.max(0,Number(backfill?.cursor)||0),pending,completed:backfill?.completed||null,requestsExecuted:Math.max(0,Number(backfill?.requestsExecuted)||0),lastRunAt:backfill?.lastRunAt||null,completedAt:complete?(backfill?.completedAt||null):null,lastError:backfill?.lastError||null,complete};}
async function warehouseCoverageResponse(env){const [coverage,dailyRefresh,backfill]=await Promise.all([getPrivateWarehouseCoverage(env),getPrivateFootballDailyRefreshState(env),getPrivateWarehouseBackfillState(env)]),historicalBackfill=completionSummary(backfill);return new Response(JSON.stringify({ok:coverage?.available!==false,model:coverage?.model||'private-football-warehouse-v1',private:true,claim:'MEASURED_INTERNAL_COVERAGE_ONLY',largestDatabaseClaim:false,historyTargetSeasons:10,historyPolicy:'ALL_AVAILABLE_WITH_RECENT_10_PRIORITY',maxAnalyticalFixturesPerTeam:2500,analyticalWindows:[10,25,50,100,250,500,1000,'full'],headToHeadPolicy:'ALL_AVAILABLE_WITH_FIRST_HALF_SPLITS',minorLeaguePolicy:'GLOBAL_BREADTH_NO_TOP_LEAGUE_MONOPOLY',historicalBackfill,currentSeasonRefresh:dailyRefresh||null,updatedAt:coverage?.updatedAt||null,counts:coverage?.counts||{},datasets:datasetSummary(coverage)}),{status:200,headers:JSON_HEADERS});}
async function playerPropStatusResponse(env){const latest=await readJson(store(env),PLAYER_PROP_LATEST_KEY);return new Response(JSON.stringify({ok:true,bookmakerPolicy:'BET365_ONLY',automaticBetting:false,humanReviewRequired:true,liveRefreshTargetSeconds:60,latest:latest||null}),{status:200,headers:JSON_HEADERS});}
async function fastLiveStatusResponse(env){const latest=await readFastLiveStatus(env);return new Response(JSON.stringify({ok:true,mode:'FAST_LIVE_60S_GLOBAL_ROTATION',bookmakerPolicy:'BET365_ONLY',latest:latest||null}),{status:200,headers:JSON_HEADERS});}
function scheduledTime(controller={}){const value=Number(controller?.scheduledTime);return Number.isFinite(value)?value:Date.now();}
function schedulePlayerPropsAfterLive({cycle,controller,env,ctx,scan=scanLatestBet365PlayerProps}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>scan(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
function scheduleDailyWarehouseRefreshAfterLive({cycle,controller,env,ctx,refresh=runPrivateFootballDailyRefresh}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>refresh(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);ctx.waitUntil(work);return true;}
function scheduleGovernedLiveAudit({cycle,controller,env,ctx}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const nowMs=scheduledTime(controller);const work=Promise.resolve(cycle).then(async()=>{const response=await runtime.fetch(new Request('https://internal.betpro/api/operations/pick-status'),env,ctx);if(!response?.ok)return null;const body=await response.json();return writeLiveAuditRecord(env,summarizeGovernedLiveAudit(body),nowMs);}).catch(()=>undefined);ctx.waitUntil(work);return true;}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/warehouse-coverage')return warehouseCoverageResponse(env);if(path==='/live/player-props-status')return playerPropStatusResponse(env);if(path==='/live/fast-status'||path==='/live/now')return fastLiveStatusResponse(env);if(path==='/live/audit-today')return liveAuditResponse(env);if(path==='/live/settlement-status')return settlementOperationalStatusResponse(env);if(path==='/live/learning-status')return liveLearningStatusResponse(env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    if(controller?.cron===FAST_LIVE_CRON)return runFastLiveCycle(env,{nowMs:scheduledTime(controller)});
    if(controller?.cron===SETTLEMENT_CRON)return Promise.allSettled([runtime.scheduled(controller,env,ctx),runLegacyManualLiveSettlementReconciliation(env,{nowMs:scheduledTime(controller)}),settleLiveObservations(env,{nowMs:scheduledTime(controller)})]);
    const cycle=runtime.scheduled(controller,env,ctx);
    schedulePlayerPropsAfterLive({cycle,controller,env,ctx});
    scheduleDailyWarehouseRefreshAfterLive({cycle,controller,env,ctx});
    scheduleGovernedLiveAudit({cycle,controller,env,ctx});
    return cycle;
  }
};

export{FAST_LIVE_CRON,FAST_LIVE_STATUS_KEY,datasetSummary,completionSummary,warehouseCoverageResponse,playerPropStatusResponse,fastLiveStatusResponse,schedulePlayerPropsAfterLive,scheduleDailyWarehouseRefreshAfterLive,scheduleGovernedLiveAudit};
