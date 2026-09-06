import { runVerifiedLiveRadarScan } from '../operations/live-radar-verified-scan.js';
import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import liveAdapter from '../ingestion/odds-api-io-live-consensus-prefetch-v85.js';
import { withPrivateReviewTelegramEnv } from '../operations/private-telegram-bootstrap.js';
import { sendPrivateLiveNearMissTelegramOnce } from './live-candidate-private-telegram-once.js';
import { scanLatestBet365PlayerProps } from '../intelligence/bet365-live-player-prop-scanner.js';
import { summarizeFastLiveAudit, writeLiveAuditRecord } from '../operations/live-daily-audit-ledger.js';

const { readLiveCatalogCache } = liveAdapter;

export const FAST_LIVE_CRON='* * * * *';
export const FAST_LIVE_STATUS_KEY='betpro:live-fast:status:v1';
const ROTATION_KEY='betpro:live-fast:rotation:v1';
// Deep verification remains bounded because statistics/history/Bet365 calls are expensive. The
// lightweight universe observer below records up to 250 LIVE fixtures from the single live=all
// response plus the Bet365 catalog, so BetPro no longer confuses "deep-scanned this minute" with
// "all LIVE matches currently visible".
const FAST_SCAN_LIMIT=20;
const FAST_UNIVERSE_RECORD_LIMIT=250;
const FAST_BET365_QUERY_LIMIT=4;
const FAST_HISTORY_LIMIT=1;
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
function compactApiFixture(row={}){return{fixtureId:row?.fixture?.id??null,minute:row?.fixture?.status?.elapsed??null,status:row?.fixture?.status?.short??null,competition:text(row?.league?.name)||null,homeTeam:text(row?.teams?.home?.name)||null,awayTeam:text(row?.teams?.away?.name)||null,scoreline:`${row?.goals?.home??0}-${row?.goals?.away??0}`};}
function compactBet365Event(event={}){return{eventId:event?.id??event?.eventId??null,startsAt:event?.startsAt??event?.kickoff??event?.startTime??null,competition:text(event?.league?.name??event?.competition??event?.sportName)||null,homeTeam:text(event?.homeTeam??event?.home??event?.participants?.[0]?.name)||null,awayTeam:text(event?.awayTeam??event?.away??event?.participants?.[1]?.name)||null};}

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
    telemetry.competitions=[...new Set(rows.map(row=>text(row?.league?.name)).filter(Boolean))];
    telemetry.fullUniverse=rows.slice(0,FAST_UNIVERSE_RECORD_LIMIT).map(compactApiFixture);
    telemetry.fullUniverseTruncated=rows.length>FAST_UNIVERSE_RECORD_LIMIT;
    await writeJson(kv,ROTATION_KEY,{cursor:nextCursor,updatedAt:new Date(nowMs).toISOString(),universeCount:rows.length},86400);
    return rotated;
  };
}

export async function runFastLiveCycle(env={},options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const kv=store(env),startedAt=new Date(nowMs).toISOString();
  const bet365Catalog=await readLiveCatalogCache(env,nowMs).catch(()=>null);
  const bet365Events=Array.isArray(bet365Catalog?.events)?bet365Catalog.events:[];
  if(deepLiveMinute(nowMs)){
    const status={model:'betpro-fast-live-cycle-v53',bookmakerPolicy:'BET365_ONLY',cadenceSeconds:60,startedAt,completedAt:new Date().toISOString(),ok:true,skipped:true,reason:'DEEP_LIVE_CYCLE_OWNS_THIS_MINUTE',universe:{monitoringMode:'FULL_UNIVERSE_LIGHTWEIGHT_PLUS_ROTATING_DEEP_SCAN',apiFootballCount:0,bet365CatalogCount:bet365Events.length,coverageGap:bet365Events.length,deepScanLimit:FAST_SCAN_LIMIT,deepCoverageHorizonMinutes:null,rotationStart:null,rotationNext:null,fixtureIds:[],competitions:[],apiFootballFixtures:[],bet365Events:bet365Events.slice(0,FAST_UNIVERSE_RECORD_LIMIT).map(compactBet365Event)},scan:{mode:null,liveFixturesReceived:0,eventsAnalyzed:0,actionableEvents:0,picksReady:0,blocker:null,bet365PayloadFixtures:0,bet365Matched:0},sidecars:[],safety:{automaticBetting:false,publish:false,humanReviewRequired:true}};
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
  const apiCount=Number(rotation.universeCount||0);
  const bet365Count=bet365Events.length;
  const status={
    model:'betpro-fast-live-cycle-v53',
    bookmakerPolicy:'BET365_ONLY',
    cadenceSeconds:60,
    startedAt,
    completedAt:new Date().toISOString(),
    ok:Boolean(scan?.ok)&&!error,
    error,
    universe:{monitoringMode:'FULL_UNIVERSE_LIGHTWEIGHT_PLUS_ROTATING_DEEP_SCAN',apiFootballCount:apiCount,bet365CatalogCount:bet365Count,coverageGap:Math.max(0,bet365Count-apiCount),deepScanLimit:FAST_SCAN_LIMIT,deepCoverageHorizonMinutes:apiCount?Math.ceil(apiCount/FAST_SCAN_LIMIT):null,rotationStart:Number(rotation.rotationStart||0),rotationNext:Number(rotation.rotationNext||0),fixtureIds:rotation.fixtureIds||[],competitions:rotation.competitions||[],apiFootballFixtures:rotation.fullUniverse||[],apiFootballFixturesTruncated:rotation.fullUniverseTruncated===true,bet365Events:bet365Events.slice(0,FAST_UNIVERSE_RECORD_LIMIT).map(compactBet365Event),bet365EventsTruncated:bet365Count>FAST_UNIVERSE_RECORD_LIMIT},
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
