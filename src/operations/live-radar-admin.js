import adapter from '../intelligence/api-football-live-radar-adapter.js';
import catalog from '../intelligence/live-market-catalog.js';
import backpressure from '../intelligence/api-football-backpressure.js';
import priorityReservation from '../intelligence/api-football-priority-reservation.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const { buildApiFootballLiveRadar } = adapter;
const { catalogueSummary } = catalog;
const { requestApiFootballRows, apiFootballRateSnapshot } = backpressure;
const { criticalWindowActive } = priorityReservation;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const DEFAULT_API_BASE = 'https://v3.football.api-sports.io';
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;
// 2026-09-05 (P0, real production evidence): the fast LIVE lane (live-fast-cycle-v53.js,
// FAST_LIVE_CRON='* * * * *') runs this scan on a real ~60s cadence, but both TTLs below were set
// AT OR BELOW that exact cadence (45s and 60s) -- guaranteeing a miss on every single tick, since
// by the time cycle N+1's request lands, real scheduling/processing latency has always pushed
// elapsed time past a boundary equal to the interval itself. A real read-only production capture
// confirmed this empirically: {"cache":{"hits":0,"misses":1,...},"scanCache":{"reused":false,...}}
// on a completely ordinary tick. Every one of these misses is a full, real, avoidable
// /fixtures?live=all (+ statistics/Bet365 sub-requests) call against the exact API-Football daily
// quota LIVE and PREMATCH depend on. Raising both TTLs comfortably above the real 60s cadence lets
// roughly every other tick reuse the immediately-preceding real result instead of re-fetching
// near-identical data 15-30 seconds later -- cutting real fast-lane request volume without
// changing what gets scanned, how many fixtures, or any freshness/quality gate: a reused snapshot
// still carries its real ageSeconds/staleTtlSeconds, and the separate, unrelated Bet365 quote
// freshness gate (MAX_QUOTE_AGE_MS=900000, 15 minutes) is untouched -- a snapshot at most ~90s old
// is nowhere near that ceiling.
const CACHE_TTL_MS = 75_000;
const STALE_TTL_MS = 180_000;
const SCAN_CACHE_TTL_MS = 90_000;
const FULL_SCAN_STALE_TTL_MS = 300_000;
const FIXTURES_ONLY_SCAN_STALE_TTL_MS = 1_200_000;
const SCAN_SNAPSHOT_KV_TTL_SECONDS = 1_500;
const SCAN_SNAPSHOT_KEY = 'betpro:live-api:scan-snapshot-v1';
const memoryCache = new Map();
const memoryScanSnapshots = new Map();

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function apiKey(env={}){ return text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY); }
function legacyApiBase(env={}){
  const configured=text(env.BETPRO_API_FOOTBALL_URL);
  if(!configured) return DEFAULT_API_BASE;
  try{
    const url=new URL(configured);
    if(url.protocol!=='https:') return DEFAULT_API_BASE;
    return url.origin;
  }catch(_){
    return DEFAULT_API_BASE;
  }
}
// 2026-08-09 (issue #837, CEO architectural directive): BETPRO_API_FOOTBALL_PROXY_BASE_URL is the
// one, unified control the CEO configures to route every real API-Football consumer through a
// dedicated fixed egress IP -- it always wins when set; this file's existing BETPRO_API_FOOTBALL_URL
// override keeps working unchanged as a fallback when the new var isn't set.
function apiBase(env={}){ return resolveApiFootballBaseUrl(env,legacyApiBase(env)); }
function safeLimit(value){ const parsed=Number(value); return Number.isFinite(parsed) ? Math.max(1,Math.min(MAX_LIMIT,Math.floor(parsed))) : DEFAULT_LIMIT; }
function safety(){ return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true }; }
function errorDetail(error){ return String(error?.message||error); }
function diagnosticErrorDetail(error){ return errorDetail(error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,500); }
function isRateLimit(error){ return Boolean(error?.rateLimited) || /429|rate.?limit|too many requests/i.test(errorDetail(error)); }
function credentialFingerprint(value){
  let hash=2166136261;
  for(const char of text(value)){
    hash^=char.charCodeAt(0);
    hash=Math.imul(hash,16777619);
  }
  return `fnv1a-${(hash>>>0).toString(16).padStart(8,'0')}`;
}
function scanScope(env={}){ return credentialFingerprint(`${apiBase(env)}:${apiKey(env)}`); }
function cacheKey(path,scope){ return `betpro:live-api:${scope}:${path.replace(/[^a-z0-9]+/gi,'_').slice(0,160)}`; }
function scanSnapshotKey(scope){ return `${SCAN_SNAPSHOT_KEY}:${scope}`; }
function responseQuota(response,path){
  const read=name=>text(response?.headers?.get?.(name)) || null;
  return {
    path,
    status:Number(response?.status)||null,
    requestLimit:read('x-ratelimit-requests-limit'),
    requestsRemaining:read('x-ratelimit-requests-remaining'),
    minuteLimit:read('x-ratelimit-limit'),
    minuteRemaining:read('x-ratelimit-remaining'),
    retryAfter:read('retry-after')
  };
}

async function readCache(env,path,scope=scanScope(env)){
  const key=cacheKey(path,scope);
  const memory=memoryCache.get(key);
  if(memory) return memory;
  try{
    if(env?.LIVE_KV?.get){
      const stored=await env.LIVE_KV.get(key,{ type:'json' });
      if(stored && Number.isFinite(stored.savedAt) && Array.isArray(stored.data)){
        memoryCache.set(key,stored);
        return stored;
      }
    }
  }catch(_){}
  return null;
}

async function writeCache(env,path,data,now=Date.now(),scope=scanScope(env)){
  const key=cacheKey(path,scope);
  const record={ savedAt:now,data };
  memoryCache.set(key,record);
  try{
    if(env?.LIVE_KV?.put) await env.LIVE_KV.put(key,JSON.stringify(record),{ expirationTtl:300 });
  }catch(_){}
}

async function readScanSnapshot(env,scope=scanScope(env)){
  const memory=memoryScanSnapshots.get(scope);
  if(memory) return memory;
  try{
    if(env?.LIVE_KV?.get){
      const stored=await env.LIVE_KV.get(scanSnapshotKey(scope),{ type:'json' });
      if(stored && Number.isFinite(stored.savedAt) && stored.result && typeof stored.result === 'object'){
        memoryScanSnapshots.set(scope,stored);
        return stored;
      }
    }
  }catch(_){}
  return null;
}

async function writeScanSnapshot(env,result,now=Date.now(),scope=scanScope(env)){
  const record={ savedAt:now,result };
  memoryScanSnapshots.set(scope,record);
  try{
    if(env?.LIVE_KV?.put) await env.LIVE_KV.put(scanSnapshotKey(scope),JSON.stringify(record),{ expirationTtl:SCAN_SNAPSHOT_KV_TTL_SECONDS });
  }catch(_){}
}

function reuseSnapshot(snapshot,limit,{ stale=false,providerErrors=[],staleTtlMs=FULL_SCAN_STALE_TTL_MS,deferredForPriority=false }={}){
  const ageMs=Math.max(0,Date.now()-snapshot.savedAt);
  const events=Array.isArray(snapshot?.result?.events) ? snapshot.result.events.slice(0,limit) : [];
  const candidates=events.filter(event=>event.radar?.allowed && Array.isArray(event.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length>0);
  return {
    ...snapshot.result,
    ok:true,
    degraded:Boolean(stale || snapshot.result?.degraded || providerErrors.length),
    partial:Boolean(stale || snapshot.result?.partial || providerErrors.length),
    liveFixturesReceived:events.length,
    eventsAnalyzed:events.length,
    actionableEvents:candidates.length,
    events,
    candidates,
    providerErrors:providerErrors.length ? providerErrors : (snapshot.result?.providerErrors || []),
    scanCache:{ ...snapshot.result?.scanCache,reused:true,stale,deferredForPriority,ageSeconds:Math.round(ageMs/1000),ttlSeconds:SCAN_CACHE_TTL_MS/1000,staleTtlSeconds:staleTtlMs/1000 },
    generatedAt:new Date().toISOString()
  };
}

async function apiGet(fetchImpl,key,base,path,diagnostics,requestRows=requestApiFootballRows,store=null){
  return requestRows({
    url:`${base}${path}`,
    headers:{ 'x-apisports-key':key },
    fetchImpl,
    store,
    onResponse(response){
      const quota=responseQuota(response,path);
      diagnostics.responses.push(quota);
      return quota;
    }
  });
}

async function cachedApiGet(env,fetchImpl,key,base,path,diagnostics,scope=credentialFingerprint(`${base}:${key}`),requestRows=requestApiFootballRows){
  const now=Date.now();
  const cached=await readCache(env,path,scope);
  if(cached && now-cached.savedAt<=CACHE_TTL_MS){
    diagnostics.hits+=1;
    return cached.data;
  }
  diagnostics.misses+=1;
  diagnostics.upstreamAttempts+=1;
  try{
    const data=await apiGet(fetchImpl,key,base,path,diagnostics,requestRows,env?.LIVE_KV);
    diagnostics.upstreamRequests+=1;
    await writeCache(env,path,data,now,scope);
    return data;
  }catch(error){
    if(cached && now-cached.savedAt<=STALE_TTL_MS && isRateLimit(error)){
      diagnostics.staleFallbacks+=1;
      diagnostics.rateLimits+=1;
      return cached.data;
    }
    if(isRateLimit(error)) diagnostics.rateLimits+=1;
    throw error;
  }
}

// referee/venueId/venueName/venueCity: the real API-Football /fixtures?live=all row already
// carries these (same fixture.referee / fixture.venue.{id,name,city} shape this warehouse's own
// compactFixtureRow() and private-football-directory.js's indexFixtureRows() already read off the
// prematch /fixtures endpoint -- it's the same provider endpoint family, just filtered live=all),
// but this flattening function previously dropped them, so no LIVE event ever carried real
// referee/venue identity forward into the radar/consensus/dossier pipeline even when the raw
// provider payload had it. Kept as raw external ids/names here (never canonicalized) to match how
// homeTeamId/awayTeamId are already left raw on this same object -- canonicalization happens at
// the point of use, same as canonicalTeamIdentity() does for the team ids downstream.
function fixtureSummary(fixture={}){
  return {
    fixtureId:fixture?.fixture?.id ?? null,
    competitionId:fixture?.league?.id ?? null,
    homeTeamId:fixture?.teams?.home?.id ?? null,
    awayTeamId:fixture?.teams?.away?.id ?? null,
    status:fixture?.fixture?.status?.short ?? null,
    minute:fixture?.fixture?.status?.elapsed ?? null,
    competition:fixture?.league?.name ?? null,
    homeTeam:fixture?.teams?.home?.name ?? null,
    awayTeam:fixture?.teams?.away?.name ?? null,
    scoreline:`${fixture?.goals?.home ?? 0}-${fixture?.goals?.away ?? 0}`,
    referee:text(fixture?.fixture?.referee)||null,
    venueId:fixture?.fixture?.venue?.id ?? null,
    venueName:text(fixture?.fixture?.venue?.name)||null,
    venueCity:text(fixture?.fixture?.venue?.city)||null
  };
}

function coverageSummary(events=[]){
  const catalogued=new Set();
  const supported=new Set();
  const signalled=[];
  for(const event of events){
    for(const market of event?.radar?.marketCoverage?.catalog || []) catalogued.add(market);
    for(const market of event?.radar?.marketCoverage?.supportedByStats || []) supported.add(market);
    for(const item of event?.radar?.recommendedMarkets || []) signalled.push({ fixtureId:event.fixtureId,market:item.market,selection:item.selection,status:item.status });
  }
  return {
    signalFamiliesCatalogued:catalogued.size,
    signalFamilies:[...catalogued],
    signalFamiliesSupportedByStats:[...supported],
    fullMarketCatalog:catalogueSummary(),
    signalsGenerated:signalled.length,
    signals:signalled,
    quotedMarkets:0,
    bet365VerifiedMarkets:0,
    picksReady:0,
    blocker:'LIVE_MARKET_QUOTES_REQUIRED'
  };
}

export async function runLiveRadarScan(env={},options={}){
  const key=apiKey(env);
  if(!key) return { ok:false,error:'api_football_not_configured',events:[],safety:safety() };
  const fetchImpl=options.fetchImpl || fetch;
  const requestRows=options.requestRows || requestApiFootballRows;
  const limit=safeLimit(options.limit);
  const deferStatistics=options.deferStatistics===true;
  const base=apiBase(env);
  const now=Date.now();
  const scope=`${scanScope(env)}:${deferStatistics?'fixtures-only':'full'}`;
  const staleTtlMs=deferStatistics ? FIXTURES_ONLY_SCAN_STALE_TTL_MS : FULL_SCAN_STALE_TTL_MS;
  const scanSnapshot=await readScanSnapshot(env,scope);
  if(scanSnapshot && now-scanSnapshot.savedAt<=SCAN_CACHE_TTL_MS) return reuseSnapshot(scanSnapshot,limit,{ staleTtlMs });
  // 2026-08-04 (issue #837 follow-through): if the narrow, higher-value PREMATCH/third-bookmaker
  // recovery path has an active reservation on the shared real per-minute budget, defer to the
  // existing stale-snapshot fallback instead of competing for it -- but only when a usable stale
  // snapshot actually exists, so a cold LIVE lane is never left with nothing to serve.
  const priorityHoldsWindow=await criticalWindowActive(env,now);
  if(scanSnapshot && priorityHoldsWindow) return reuseSnapshot(scanSnapshot,limit,{ stale:true,deferredForPriority:true,staleTtlMs });
  // 2026-08-07 (issue #837 follow-through): real evidence (audit-only scan runs 31170928056 and
  // 31171800249, both minutes after a PREMATCH reservation was in effect) showed the deferral
  // above only protects the shared real per-minute budget when a stale snapshot already exists to
  // fall back on. On a cold cache -- KV snapshot TTL expired, scope fingerprint changed after a
  // deploy, or the first LIVE tick since a restart -- the reservation was silently ignored and
  // this function fell straight into the real /fixtures?live=all + per-fixture /fixtures/statistics
  // loop below, still competing for the exact budget the PREMATCH critical window exists to
  // protect. Defer unconditionally instead: with nothing to fall back on, report zero events
  // (honest, not fabricated) rather than make real calls during an active reservation.
  if(!scanSnapshot && priorityHoldsWindow){
    return {
      ok:true,
      degraded:true,
      partial:true,
      mode:'api-football-live-radar-deferred-no-snapshot-v1',
      liveFixturesReceived:0,
      eventsAnalyzed:0,
      actionableEvents:0,
      events:[],
      candidates:[],
      providerErrors:[],
      providerDiagnostics:{ sharedBackpressure:true,sharedRateState:apiFootballRateSnapshot() },
      marketCoverage:coverageSummary([]),
      cache:{ hits:0,misses:0,staleFallbacks:0,upstreamAttempts:0,upstreamRequests:0,rateLimits:0,ttlSeconds:CACHE_TTL_MS/1000,kvEnabled:Boolean(env?.LIVE_KV?.get&&env?.LIVE_KV?.put),responses:[],scope },
      scanCache:{ reused:false,stale:false,deferredForPriority:true,ageSeconds:0,ttlSeconds:SCAN_CACHE_TTL_MS/1000,staleTtlSeconds:staleTtlMs/1000,scope },
      safety:safety(),
      generatedAt:new Date().toISOString()
    };
  }

  const cache={ hits:0,misses:0,staleFallbacks:0,upstreamAttempts:0,upstreamRequests:0,rateLimits:0,ttlSeconds:CACHE_TTL_MS/1000,kvEnabled:Boolean(env?.LIVE_KV?.get&&env?.LIVE_KV?.put),responses:[],scope };
  const providerErrors=[];
  let fixtures=[];
  try{
    fixtures=(await cachedApiGet(env,fetchImpl,key,base,'/fixtures?live=all',cache,scope,requestRows)).slice(0,limit);
  }catch(error){
    providerErrors.push({ scope:'fixtures',error:isRateLimit(error)?'API_FOOTBALL_RATE_LIMITED':errorDetail(error),detail:diagnosticErrorDetail(error),quota:error?.providerQuota||null });
    if(scanSnapshot && now-scanSnapshot.savedAt<=staleTtlMs) return reuseSnapshot(scanSnapshot,limit,{ stale:true,providerErrors,staleTtlMs });
  }
  const events=[];
  for(const fixture of fixtures){
    const fixtureId=fixture?.fixture?.id;
    let statistics=[];
    let statisticsError=deferStatistics?'LIVE_STATS_DEFERRED':null;
    try{
      if(fixtureId && !deferStatistics) statistics=await cachedApiGet(env,fetchImpl,key,base,`/fixtures/statistics?fixture=${encodeURIComponent(fixtureId)}`,cache,scope,requestRows);
    }catch(error){
      statisticsError=isRateLimit(error)?'API_FOOTBALL_RATE_LIMITED':errorDetail(error);
      providerErrors.push({ scope:'statistics',fixtureId,error:statisticsError,detail:diagnosticErrorDetail(error),quota:error?.providerQuota||null });
    }
    const radar=buildApiFootballLiveRadar({ fixture,statistics });
    events.push({ ...fixtureSummary(fixture),statisticsError,radar });
  }
  const actionable=events.filter(event=>event.radar?.allowed && Array.isArray(event.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length>0);
  const degraded=providerErrors.length>0;
  const configuredBase=text(env.BETPRO_API_FOOTBALL_URL);
  const result={
    ok:true,
    degraded,
    partial:degraded,
    mode:deferStatistics?'api-football-live-radar-fixtures-first-v1':'api-football-live-radar-scan-v8',
    liveFixturesReceived:fixtures.length,
    eventsAnalyzed:events.length,
    actionableEvents:actionable.length,
    events,
    candidates:actionable,
    providerErrors,
    providerDiagnostics:{
      apiBase:base,
      apiBaseSource:configuredBase && base!==DEFAULT_API_BASE ? 'BETPRO_API_FOOTBALL_URL' : 'DEFAULT_API_BASE',
      credentialSource:text(env.BETPRO_API_FOOTBALL_KEY)?'BETPRO_API_FOOTBALL_KEY':'API_SPORTS_KEY',
      credentialFingerprint:credentialFingerprint(key),
      configuredUrlPresent:Boolean(configuredBase),
      configuredUrlIgnored:false,
      configuredUrlNormalized:Boolean(configuredBase && base!==configuredBase.replace(/\/$/,'')),
      statisticsDeferred:deferStatistics,
      quotaResponses:cache.responses,
      sharedBackpressure:true,
      sharedRateState:apiFootballRateSnapshot()
    },
    marketCoverage:coverageSummary(events),
    cache,
    scanCache:{ reused:false,stale:false,ageSeconds:0,ttlSeconds:SCAN_CACHE_TTL_MS/1000,staleTtlSeconds:staleTtlMs/1000,scope },
    safety:safety(),
    generatedAt:new Date().toISOString()
  };
  if(events.length>0) await writeScanSnapshot(env,result,now,scope);
  return result;
}

export async function handleLiveRadarAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let body={};
  try{ body=await request.json(); }catch(_){}
  try{
    const result=await runLiveRadarScan(env,{ limit:body?.limit });
    return json(result,result.ok?200:424);
  }catch(error){
    const detail=diagnosticErrorDetail(error);
    const auth=/401|403|auth/i.test(detail);
    return json({ ok:false,error:auth?'API_FOOTBALL_AUTH_DENIED':'LIVE_RADAR_SCAN_FAILED',detail,safety:fixedSafety },auth?403:424);
  }
}
