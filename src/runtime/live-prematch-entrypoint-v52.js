import runtime from './live-prematch-entrypoint-v51.js';
import { LIVE_CRON } from './live-prematch-schedule-v50.js';
import { getPrivateWarehouseCoverage } from '../intelligence/private-football-warehouse.js';
import { scanLatestBet365PlayerProps, LATEST_KEY as PLAYER_PROP_LATEST_KEY } from '../intelligence/bet365-live-player-prop-scanner.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function readJson(kv,key){if(!kv?.get)return null;try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function datasetSummary(coverage={}){const datasets=coverage?.datasets&&typeof coverage.datasets==='object'?coverage.datasets:{};return Object.fromEntries(Object.entries(datasets).map(([name,value])=>[name,{count:Number(value?.count??coverage?.counts?.[name]??0)||0,lastUpdatedAt:value?.lastUpdatedAt||null,season:value?.season||null,competitionId:value?.competitionId||null,teams:Number(value?.teams)||0,players:Number(value?.players)||0,events:Number(value?.events)||0,lineups:Number(value?.lineups)||0,statistics:Number(value?.statistics)||0}]));}
async function warehouseCoverageResponse(env){const coverage=await getPrivateWarehouseCoverage(env);return new Response(JSON.stringify({ok:coverage?.available!==false,model:coverage?.model||'private-football-warehouse-v1',private:true,claim:'MEASURED_INTERNAL_COVERAGE_ONLY',largestDatabaseClaim:false,updatedAt:coverage?.updatedAt||null,counts:coverage?.counts||{},datasets:datasetSummary(coverage)}),{status:200,headers:JSON_HEADERS});}
async function playerPropStatusResponse(env){const latest=await readJson(store(env),PLAYER_PROP_LATEST_KEY);return new Response(JSON.stringify({ok:true,bookmakerPolicy:'BET365_ONLY',automaticBetting:false,humanReviewRequired:true,latest:latest||null}),{status:200,headers:JSON_HEADERS});}
function schedulePlayerPropsAfterLive({cycle,controller,env,ctx,scan=scanLatestBet365PlayerProps}={}){if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;const work=Promise.resolve(cycle).then(()=>scan(env,{nowMs:Number(controller?.scheduledTime)||Date.now()})).catch(()=>undefined);ctx.waitUntil(work);return true;}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/warehouse-coverage')return warehouseCoverageResponse(env);if(path==='/live/player-props-status')return playerPropStatusResponse(env);return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const cycle=runtime.scheduled(controller,env,ctx);schedulePlayerPropsAfterLive({cycle,controller,env,ctx});return cycle;}
};

export{datasetSummary,warehouseCoverageResponse,playerPropStatusResponse,schedulePlayerPropsAfterLive};
