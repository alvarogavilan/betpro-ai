import { runVerifiedLiveRadarScan } from '../operations/live-radar-verified-scan.js';
import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import { withPrivateReviewTelegramEnv } from '../operations/private-telegram-bootstrap.js';
import { sendPrivateLiveNearMissTelegramOnce } from './live-candidate-private-telegram-once.js';
import { scanLatestBet365PlayerProps } from '../intelligence/bet365-live-player-prop-scanner.js';
import { summarizeFastLiveAudit, writeLiveAuditRecord } from '../operations/live-daily-audit-ledger.js';

export const FAST_LIVE_CRON='* * * * *';
export const FAST_LIVE_STATUS_KEY='betpro:live-fast:status:v1';
const ROTATION_KEY='betpro:live-fast:rotation:v1';
const FAST_SCAN_LIMIT=20;
const FAST_BET365_QUERY_LIMIT=4;
const FAST_HISTORY_LIMIT=1;
// 2026-09-06 (CTO P0, real production evidence): the API-Football Ultra plan (75,000 requests/day,
// confirmed via real response headers) replaces the exhausted Pro-tier quota this value of 1 was
// sized for. A real forced cycle today showed 19-20 real LIVE fixtures genuinely eligible for
// statistics recovery every minute while only 1 ever got checked, so real signal already present
// upstream (Bet365-matched fixtures, real live data) never converted into a market signal at all.
const FAST_STATISTICS_RECOVERY_LIMIT=10;
const FAST_EMPTY_STATISTICS_ATTEMPTS=2;
const DEEP_LIVE_MINUTES=new Set([10,25,40,55]);

function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function text(value){return String(value??'').trim();}
async function readJson(kv,key,fallback=null){if(!kv?.get)return fallback;try{const raw=await kv.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value,ttl=3600){if(!kv?.put)return false;try{await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});return true;}catch{return false;}}
function isLiveUniverseRequest(url=''){try{const parsed=new URL(url);return parsed.pathname.endsWith('/fixtures')&&parsed.searchParams.get('live')==='all';}catch{return false;}}
function rotateRows(rows=[],start=0){if(!Array.isArray(rows)||rows.length<=1)return Array.isArray(rows)?rows:[];const safe=((Number(start)||0)%rows.length+rows.length)%rows.length;return rows.slice(safe).concat(rows.slice(0,safe));}
function deepLiveMinute(nowMs=Date.now()){return DEEP_LIVE_MINUTES.has(new Date(nowMs).getUTCMinutes());}
function nearestLiveBlocker(scan={}){const events=Array.isArray(scan?.events)?scan.events:[];const eventBlockers=events.map(event=>text(event?.radar?.bet365SignalDiagnostics?.finalBlocker)).filter(Boolean);const meaningful=eventBlockers.find(code=>code!=='LIVE_MARKET_QUOTES_REQUIRED');return meaningful||eventBlockers[0]||scan?.marketCoverage?.blocker||null;}

export function buildRotatingLiveRequestRows(env={},nowMs=Date.now(),baseRequestRows=requestApiFootballRows,telemetry={}){
  return async function rotatingRequestRows(args={}){
    const rows=await baseRequestRows(args);
    if(!isLiveUniverseRequest(args?.url)||!Array.isArray(rows)||!rows.length)return rows;
    const kv=store(env),state=await readJson(kv,ROTATION_KEY,{cursor:0});
    const cursor=Math.max(0,Math.floor(Number(state?.cursor)||0))%rows.length;
    const rotated=rotateRows(rows,cursor);
    const nextCursor=(cursor+FAST_SCAN_LIMIT)%rows.length;
    telemetry.universeCount=rows.length;
    telemetry.rotationStart=cursor;
    telemetry.rotationNext=nextCursor;
    telemetry.fixtureIds=rotated.slice(0,FAST_SCAN_LIMIT).map(row=>row?.fixture?.id??null).filter(Boolean);
    telemetry.competitions=[...new Set(rotated.slice(0,FAST_SCAN_LIMIT).map(row=>text(row?.league?.name)).filter(Boolean))];
    await writeJson(kv,ROTATION_KEY,{cursor:nextCursor,updatedAt:new Date(nowMs).toISOString(),universeCount:rows.length},86400);
    return rotated;
  };
}

export async function runFastLiveCycle(env={},options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const kv=store(env),startedAt=new Date(nowMs).toISOString();
  if(deepLiveMinute(nowMs)){
    const status={model:'betpro-fast-live-cycle-v53',bookmakerPolicy:'BET365_ONLY',cadenceSeconds:60,startedAt,completedAt:new Date().toISOString(),ok:true,skipped:true,reason:'DEEP_LIVE_CYCLE_OWNS_THIS_MINUTE',universe:{count:0,rotationStart:null,rotationNext:null,fixtureIds:[],competitions:[]},scan:{mode:null,liveFixturesReceived:0,eventsAnalyzed:0,actionableEvents:0,picksReady:0,blocker:null,bet365PayloadFixtures:0,bet365Matched:0},sidecars:[],safety:{automaticBetting:false,publish:false,humanReviewRequired:true}};
    await writeJson(kv,FAST_LIVE_STATUS_KEY,status,7200);
    return status;
  }
  const rotation={};
  const requestRows=buildRotatingLiveRequestRows(env,nowMs,options.requestRows||requestApiFootballRows,rotation);
  let scan=null,error=null;
  try{
    scan=await (options.scan||runVerifiedLiveRadarScan)(env,{
      nowMs,
      fetchImpl:options.fetchImpl||fetch,
      requestRows,
      scanLimit:FAST_SCAN_LIMIT,
      bet365QueryLimit:FAST_BET365_QUERY_LIMIT,
      historicalContextLimit:FAST_HISTORY_LIMIT,
      statisticsRecoveryLimit:FAST_STATISTICS_RECOVERY_LIMIT,
      emptyStatisticsAttempts:FAST_EMPTY_STATISTICS_ATTEMPTS
    });
  }catch(err){error=text(err?.message||err);}
  const privateEnv=await withPrivateReviewTelegramEnv(env);
  const sidecars=[];
  if(scan?.ok){
    sidecars.push(await Promise.resolve((options.playerProps||scanLatestBet365PlayerProps)(privateEnv,{nowMs,fetchImpl:options.fetchImpl||fetch})).catch(err=>({ok:false,error:text(err?.message||err)})));
    sidecars.push(await Promise.resolve((options.notify||sendPrivateLiveNearMissTelegramOnce)(privateEnv,{nowMs,fetchImpl:options.fetchImpl||fetch})).catch(err=>({ok:false,error:text(err?.message||err)})));
  }
  const status={
    model:'betpro-fast-live-cycle-v53',
    bookmakerPolicy:'BET365_ONLY',
    cadenceSeconds:60,
    startedAt,
    completedAt:new Date().toISOString(),
    ok:Boolean(scan?.ok)&&!error,
    error,
    universe:{count:Number(rotation.universeCount||0),rotationStart:Number(rotation.rotationStart||0),rotationNext:Number(rotation.rotationNext||0),fixtureIds:rotation.fixtureIds||[],competitions:rotation.competitions||[]},
    scan:{mode:scan?.mode||null,liveFixturesReceived:Number(scan?.liveFixturesReceived||0),eventsAnalyzed:Number(scan?.eventsAnalyzed||0),actionableEvents:Number(scan?.actionableEvents||0),picksReady:Number(scan?.picksReady||0),blocker:nearestLiveBlocker(scan),bet365PayloadFixtures:Number(scan?.bet365Verification?.payloadFixturesReceived||0),bet365Matched:Number(scan?.bet365Verification?.automaticFeed?.diagnostics?.matches?.filter?.(row=>row?.matched===true)?.length||0),candidateFilterDiagnostics:(Array.isArray(scan?.events)?scan.events:[]).slice(0,FAST_SCAN_LIMIT).map(event=>({fixtureId:event?.fixtureId??null,blocker:event?.radar?.bet365SignalDiagnostics?.finalBlocker||null,totalNormalizedQuotes:Number(event?.radar?.bet365SignalDiagnostics?.totalNormalizedQuotes||0),totalBet365Quotes:Number(event?.radar?.bet365SignalDiagnostics?.totalBet365Quotes||0),candidateFilters:(Array.isArray(event?.radar?.bet365SignalDiagnostics?.candidateFilters)?event.radar.bet365SignalDiagnostics.candidateFilters:[]).slice(0,12),evaluatedMarkets:(Array.isArray(event?.radar?.verifiedMarkets)?event.radar.verifiedMarkets:[]).slice(0,12).map(item=>({market:item?.market||null,selection:item?.selection||null,line:item?.line??null,period:item?.period||'live',odds:Number(item?.bet365Quote?.decimalOdd??item?.bet365Quote?.price??0)||null,quoteTimestamp:item?.bet365Quote?.timestamp||null,modelProbability:Number(item?.modelProbability??0)||null,edge:Number(item?.edge??0)||null,expectedValue:Number(item?.expectedValue??0)||null,selectionEligible:item?.selectionEligible===true,rejectionReasons:Array.isArray(item?.rejectionReasons)?item.rejectionReasons:[]}))}))},
    sidecars:sidecars.map(item=>({ok:item?.ok===true,skipped:item?.skipped===true,reason:item?.reason||item?.error||null})),
    safety:{automaticBetting:false,publish:false,humanReviewRequired:true}
  };
  await writeJson(kv,FAST_LIVE_STATUS_KEY,status,7200);
  await writeLiveAuditRecord(env,summarizeFastLiveAudit(status),nowMs).catch(()=>undefined);
  return status;
}

export async function readFastLiveStatus(env={}){return readJson(store(env),FAST_LIVE_STATUS_KEY,null);}

export{DEEP_LIVE_MINUTES,deepLiveMinute,nearestLiveBlocker};
export default{FAST_LIVE_CRON,FAST_LIVE_STATUS_KEY,buildRotatingLiveRequestRows,runFastLiveCycle,readFastLiveStatus};
