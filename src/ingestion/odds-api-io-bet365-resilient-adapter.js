const base = require('./odds-api-io-bet365-adapter');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { fetchApiFootballBet365Reference } = require('./api-football-bet365-reference');
const { fetchSelectedBookmakerConsensus } = require('./odds-api-io-selected-consensus');

const BET365_REFERENCE_CACHE_KEY = 'provider:bet365:fresh-reference-feed:v1';
const BET365_REFERENCE_CACHE_TTL_SECONDS = 15 * 60;
const PROVIDER_AUDIT_LAST_KEY = 'provider:audit:last';
const ODDS_API_IO_COOLDOWN_KEY = 'provider:odds-api-io:cooldown:v1';
const KNOWN_RATE_LIMIT_MAX_AGE_MS = 2 * 60 * 1000;
const MAX_QUOTE_AGE_MS = Number(base.MAX_QUOTE_AGE_MS || 15 * 60 * 1000);
const ODDS_API_IO_MAX_RETRY_WAIT_MS = 65 * 1000;
const ODDS_API_IO_DEFAULT_RETRY_WAIT_MS = 2 * 1000;

function clean(value){return String(value ?? '').trim();}
function store(env={}){return env?.LIVE_KV || env?.BETPRO_MEMORY || null;}
function quoteTime(row={}){const parsed=Date.parse(row.timestamp || row.quoteTimestamp || '');return Number.isFinite(parsed)?parsed:null;}
function freshBet365Quote(row={},nowMs=Date.now()){
  if(canonicalBookmakerKey(row.bookmaker) !== 'bet365') return false;
  const stamp=quoteTime(row),age=stamp===null?NaN:nowMs-stamp;
  return Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS&&Number(row.decimalOdd)>1;
}
function compactEvent(event={},nowMs=Date.now()){
  const odds=(Array.isArray(event.odds)?event.odds:[]).filter(row=>freshBet365Quote(row,nowMs));
  if(!odds.length)return null;
  return {id:clean(event.id||event.eventId),sport:event.sport||'football',competition:event.competition||event.league||'',startsAt:event.startsAt||event.startTime||event.kickoff,homeTeam:event.homeTeam||event.home||'',awayTeam:event.awayTeam||event.away||'',status:event.status||'scheduled',odds};
}
function quoteIdentity(row={}){return[clean(row.bookmaker).toLowerCase(),clean(row.market),clean(row.period||'full_match'),clean(row.selection),row.line??'',clean(row.team),clean(row.player)].join('|');}
function mergeEvents(existing=[],incoming=[],nowMs=Date.now()){
  const byEvent=new Map();
  for(const source of [...existing,...incoming]){
    const event=compactEvent(source,nowMs);if(!event||!event.id)continue;
    if(!byEvent.has(event.id)){byEvent.set(event.id,event);continue;}
    const current=byEvent.get(event.id),quotes=new Map();
    for(const row of [...current.odds,...event.odds]){const key=quoteIdentity(row),prev=quotes.get(key);if(!prev||(quoteTime(row)||0)>=(quoteTime(prev)||0))quotes.set(key,row);}
    byEvent.set(event.id,{...current,...event,odds:[...quotes.values()]});
  }
  return [...byEvent.values()];
}
async function readCache(env={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.get)return[];
  try{const raw=await kv.get(BET365_REFERENCE_CACHE_KEY),parsed=raw?JSON.parse(raw):null;return mergeEvents([],Array.isArray(parsed?.events)?parsed.events:[],nowMs);}catch{return[];}
}
async function writeCache(env={},events=[],nowMs=Date.now()){
  const kv=store(env);if(!kv?.put)return;
  const previous=await readCache(env,nowMs),merged=mergeEvents(previous,events,nowMs);if(!merged.length)return;
  try{await kv.put(BET365_REFERENCE_CACHE_KEY,JSON.stringify({savedAt:new Date(nowMs).toISOString(),events:merged}),{expirationTtl:BET365_REFERENCE_CACHE_TTL_SECONDS});}catch{}
}
function candidateIds(candidates=[]){return new Set((Array.isArray(candidates)?candidates:[]).map(event=>clean(event?.id||event?.eventId)).filter(Boolean));}
async function cachedEventsForCandidates(env={},candidates=[],nowMs=Date.now()){
  const ids=candidateIds(candidates),events=await readCache(env,nowMs);return ids.size?events.filter(event=>ids.has(clean(event.id))):events;
}
function addRecoveryDiagnostics(discovery={},count=0,apiFootball=null){return{...discovery,bet365ReferenceCache:{attempted:true,recoveredEvents:count,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS,key:BET365_REFERENCE_CACHE_KEY},apiFootballBet365Fallback:apiFootball};}
function selectedBatchFeed(recovery={},nowMs=Date.now(),candidateCount=0){
  const discovery=recovery?.discovery||{},events=Array.isArray(recovery?.events)?recovery.events:[];
  const mode=events.length?(discovery.apiFootballThirdSourceAttempts>0?'cross_provider_three_bookmaker_consensus':'account_selected_multi_bookmaker_consensus'):(discovery.selectionInsufficient?'account_selected_bookmakers_insufficient':'account_selected_consensus_no_candidate_completed');
  return{source:'odds-api-io-selected-consensus-batch',fetchedAt:new Date(nowMs).toISOString(),events,discovery:{...discovery,mode,candidatesReceived:candidateCount,eventsAccepted:events.length,batchRecoveryConnected:true,recoveryTriggeredBy:'real_feed_pipeline_batch'}};
}
function lineAwarePeerBookmakerCount(odds=[]){
  const rows=Array.isArray(odds)?odds:[];
  let best=Math.max(0,Number(base.peerBookmakerCount(rows))||0);
  try{
    for(const market of base.LINE_GROUPED_MARKETS||[]){
      const lines=[...new Set(rows.filter(row=>clean(row?.market)===market&&Number.isFinite(Number(row?.line))).map(row=>Number(row.line)))];
      for(const line of lines){
        const books=base.completeBookmakersForMarket(rows,market,line);
        books.delete('bet365');
        best=Math.max(best,books.size);
      }
    }
  }catch{}
  return best;
}
function bet365RecoveryPeerDepth(event={}){
  try{return lineAwarePeerBookmakerCount(Array.isArray(event?.odds)?event.odds:[]);}catch{return 0;}
}
function kickoffTime(event={}){const parsed=Date.parse(event?.startsAt||event?.startTime||event?.kickoff||'');return Number.isFinite(parsed)?parsed:Number.MAX_SAFE_INTEGER;}
function prioritizeBet365RecoveryCandidates(candidates=[]){
  return (Array.isArray(candidates)?candidates:[]).map((event,index)=>({event,index,depth:bet365RecoveryPeerDepth(event),kickoff:kickoffTime(event)})).sort((a,b)=>b.depth-a.depth||a.kickoff-b.kickoff||a.index-b.index).map(entry=>entry.event);
}
function auditShowsOddsApiIoRateLimit(entry={}){
  const discovery=entry?.runtimeDiagnostics?.discovery||{};
  const consensus=discovery?.consensus||discovery?.bet365Seed?.consensus||{};
  return consensus?.rateLimited===true
    || consensus?.capabilityBlocked===true
    || clean(discovery?.consensusAugmentationError)==='odds_api_io_http_429'
    || clean(discovery?.consensusAugmentationError)==='odds_api_io_http_403'
    || clean(discovery?.bet365SeedError)==='odds_api_io_http_429'
    || clean(discovery?.bet365SeedError)==='odds_api_io_http_403';
}
function oddsApiIoRetryDelayMs(response,nowMs=Date.now()){
  if(!response)return null;
  const read=name=>response?.headers?.get?.(name)??response?.headers?.get?.(String(name).toLowerCase())??null;
  const retryAfter=read('retry-after');
  const retrySeconds=retryAfter===null||retryAfter===''?NaN:Number(retryAfter);
  if(Number.isFinite(retrySeconds)&&retrySeconds>=0)return Math.ceil(retrySeconds*1000)+250;
  const retryDate=Date.parse(retryAfter||'');
  if(Number.isFinite(retryDate))return Math.max(0,retryDate-nowMs)+250;
  const reset=read('x-ratelimit-reset');
  const resetDate=Date.parse(reset||'');
  if(Number.isFinite(resetDate))return Math.max(0,resetDate-nowMs)+250;
  const resetEpoch=reset===null||reset===''?NaN:Number(reset);
  if(Number.isFinite(resetEpoch)&&resetEpoch>0){const resetMs=resetEpoch>1e12?resetEpoch:resetEpoch*1000;return Math.max(0,resetMs-nowMs)+250;}
  return ODDS_API_IO_DEFAULT_RETRY_WAIT_MS;
}
function capture429Fetch(fetchImpl,capture){return async(...args)=>{const response=await fetchImpl(...args);if(Number(response?.status)===429)capture.response=response;return response;};}
async function sleep(ms){if(ms>0)await new Promise(resolve=>setTimeout(resolve,ms));}
// The provider's own 429 response carries the real distinction between a short temporal window,
// an endpoint-specific cap, and true plan/account quota exhaustion (x-ratelimit-limit/-remaining
// plus a body message), but nothing previously captured it -- every persisted cooldown only ever
// recorded the reset timestamp, so "why" always had to be guessed instead of read.
async function extractRateLimitContext(response){
  if(!response)return null;
  const read=name=>response?.headers?.get?.(name)??response?.headers?.get?.(String(name).toLowerCase())??null;
  const context={limit:read('x-ratelimit-limit'),remaining:read('x-ratelimit-remaining'),reset:read('x-ratelimit-reset'),retryAfter:read('retry-after'),errorMessage:null};
  try{
    const clone=typeof response.clone==='function'?response.clone():response;
    const body=await clone.json().catch(()=>null);
    if(body&&typeof body==='object')context.errorMessage=typeof body.error==='string'?body.error:(typeof body.message==='string'?body.message:null);
  }catch{}
  return context;
}
async function readOddsApiIoCooldown(env={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.get)return null;
  try{
    const raw=await kv.get(ODDS_API_IO_COOLDOWN_KEY),entry=raw?JSON.parse(raw):null,resetAtMs=Date.parse(entry?.resetAt||'');
    if(!Number.isFinite(resetAtMs)||resetAtMs<=nowMs)return null;
    return{resetAt:entry.resetAt,remainingMs:resetAtMs-nowMs,source:'persistent_429_reset',rateLimitContext:entry.rateLimitContext||null,dailyQuotaExhausted:entry.dailyQuotaExhausted===true};
  }catch{return null;}
}
// Real production evidence (2026-08-12T16:28:04Z): odds-api.io's own error body reads "You've
// hit the free plan's daily limit of 500 requests. It resets at midnight UTC." while the
// x-ratelimit-reset header still only reflects the much shorter *hourly* window -- so honoring
// only the header re-armed a same-day retry every ~hour that was guaranteed to 429 again until
// the real daily reset. When the body signals a daily-quota exhaustion, the cooldown now runs
// at least until the next UTC midnight regardless of what the header claims.
function nextUtcMidnightMs(nowMs){const date=new Date(nowMs);return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1,0,0,0,0);}
function isDailyQuotaExhausted(message){const text=String(message||'').toLowerCase();return text.includes('daily limit')||text.includes('resets at midnight');}
async function persistOddsApiIoCooldown(env={},response,nowMs=Date.now()){
  const kv=store(env);if(!kv?.put||!response||Number(response?.status)!==429)return null;
  const delayMs=oddsApiIoRetryDelayMs(response,nowMs);
  if(!Number.isFinite(delayMs)||delayMs<=ODDS_API_IO_MAX_RETRY_WAIT_MS)return null;
  const rateLimitContext=await extractRateLimitContext(response);
  const dailyQuotaExhausted=isDailyQuotaExhausted(rateLimitContext?.errorMessage);
  const headerResetAtMs=nowMs+Math.max(0,delayMs-250);
  const resetAtMs=dailyQuotaExhausted?Math.max(headerResetAtMs,nextUtcMidnightMs(nowMs)):headerResetAtMs;
  const resetAt=new Date(resetAtMs).toISOString();
  const entry={resetAt,observedAt:new Date(nowMs).toISOString(),reason:'odds_api_io_http_429',rateLimitContext,dailyQuotaExhausted};
  try{await kv.put(ODDS_API_IO_COOLDOWN_KEY,JSON.stringify(entry),{expirationTtl:Math.max(60,Math.ceil((resetAtMs-nowMs)/1000)+60)});return{...entry,remainingMs:resetAtMs-nowMs};}catch{return null;}
}
function mergeCachedIntoCandidates(result={},cached=[],candidatesInput=[]){
  const existing=new Map((Array.isArray(result.events)?result.events:[]).map(event=>[clean(event.id||event.eventId),event]));
  for(const cachedEvent of cached){const id=clean(cachedEvent.id);const candidate=(Array.isArray(candidatesInput)?candidatesInput:[]).find(row=>clean(row?.id||row?.eventId)===id);if(!candidate)continue;const current=existing.get(id),odds=base.mergeConsensusOdds(Array.isArray(candidate.odds)?candidate.odds:[],cachedEvent.odds);existing.set(id,{...candidate,...current,odds,bet365ReferenceCacheRecovered:true});}
  return [...existing.values()];
}
async function knownUpstreamOddsApiIoRateLimit(env={},nowMs=Date.now()){
  const persistent=await readOddsApiIoCooldown(env,nowMs);if(persistent)return persistent;
  const kv=store(env);if(!kv?.get)return null;
  try{
    const raw=await kv.get(PROVIDER_AUDIT_LAST_KEY),entry=raw?JSON.parse(raw):null;
    const at=Date.parse(entry?.at||''),age=nowMs-at;
    if(entry?.type!=='provider_attempt_completed'||entry?.providerId!=='the-odds-api'||!Number.isFinite(age)||age<0||age>KNOWN_RATE_LIMIT_MAX_AGE_MS||!auditShowsOddsApiIoRateLimit(entry))return null;
    return{at:entry.at,ageMs:age,source:'provider_attempt_completed'};
  }catch{return null;}
}
async function recoverConsensusWithoutOddsApiIo(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=[],upstreamRateLimit=null){
  const baseDiscovery={mode:'known_upstream_odds_api_io_429_recovery',rateLimited:true,upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit};
  const cached=await cachedEventsForCandidates(env,candidatesInput,nowMs);
  if(cached.length){
    const events=mergeCachedIntoCandidates({events:[]},cached,candidatesInput);
    return{source:'odds-api-io-known-rate-limit-recovery',fetchedAt:new Date(nowMs).toISOString(),events,discovery:addRecoveryDiagnostics(baseDiscovery,cached.length,null)};
  }
  const prioritizedCandidates=prioritizeBet365RecoveryCandidates(candidatesInput),topPeerDepth=bet365RecoveryPeerDepth(prioritizedCandidates[0]);
  const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs,prioritizedCandidates);
  const discovery=addRecoveryDiagnostics({...baseDiscovery,bet365RecoveryPrioritization:{mode:'complete_exact_line_peer_depth_then_kickoff',candidatesReceived:Array.isArray(candidatesInput)?candidatesInput.length:0,topPeerDepth}},0,fallback?.discovery||null);
  if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{source:'api-football-bet365-reference',fetchedAt:new Date(nowMs).toISOString(),events:fallback.events,discovery};}
  return{source:'odds-api-io-known-rate-limit-recovery',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery};
}

async function fetchOddsApiIoConsensusBatch(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=[]){
  const upstreamRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs);
  if(upstreamRateLimit)return recoverConsensusWithoutOddsApiIo(env,fetchImpl,nowMs,candidatesInput,upstreamRateLimit);

  // Production calls this batch path. The selected-roster recovery is primary because it asks
  // odds-api.io only for bookmakers the account actually exposes. If that price request itself
  // is rate-limited before Bet365 is acquired, immediately restore the resilient Bet365-first
  // path: fresh Bet365 cache or targeted API-Football bookmaker=8, while preserving the existing
  // The Odds API peer quotes already attached to candidates. Never spend another odds-api.io
  // price request merely because the selected roster was readable.
  let selectedRateLimitDiscovery=null;
  try{
    const selected=await fetchSelectedBookmakerConsensus(base,env,fetchImpl,nowMs,candidatesInput,base.consensusBookmakers(env));
    const rosterEstablished=selected?.discovery?.selectedEndpointStatus===200||['cache','stale_cache_after_rate_limit'].includes(selected?.discovery?.selectedBookmakersSource);
    if(rosterEstablished){
      if(selected?.discovery?.rateLimited===true&&(!Array.isArray(selected?.events)||selected.events.length===0)){
        selectedRateLimitDiscovery=selected.discovery;
      }else{
        const feed=selectedBatchFeed(selected,nowMs,Array.isArray(candidatesInput)?candidatesInput.length:0);
        if(feed.events.length)await writeCache(env,feed.events,nowMs);
        return feed;
      }
    }
  }catch(_){/* fall through to the proven resilient legacy path */}

  const selectedRecoveryMeta=()=>selectedRateLimitDiscovery?{batchRecoveryConnected:true,recoveryTriggeredBy:'selected_price_429_reset_aware_multi',selectedBookmakerConsensus:selectedRateLimitDiscovery}:{};
  const firstCapture={response:null};
  let result=await base.fetchOddsApiIoConsensusBatch(env,capture429Fetch(fetchImpl,firstCapture),nowMs,candidatesInput);
  if(selectedRateLimitDiscovery)result={...result,discovery:{...(result?.discovery||{}),...selectedRecoveryMeta()}};
  if(Array.isArray(result?.events)&&result.events.length)await writeCache(env,result.events,nowMs);
  if(result?.discovery?.rateLimited===true){
    const cachedBeforeRetry=await cachedEventsForCandidates(env,candidatesInput,nowMs);
    if(cachedBeforeRetry.length){
      return{...result,events:mergeCachedIntoCandidates(result,cachedBeforeRetry,candidatesInput),discovery:addRecoveryDiagnostics({...result.discovery,rateLimitRetry:{attempted:false,firstAttemptRateLimited:true,reason:'FRESH_CACHE_AVAILABLE'}},cachedBeforeRetry.length,null)};
    }
    const delayMs=oddsApiIoRetryDelayMs(firstCapture.response,nowMs);
    if(firstCapture.response&&Number.isFinite(delayMs)&&delayMs>=0&&delayMs<=ODDS_API_IO_MAX_RETRY_WAIT_MS){
      await sleep(delayMs);
      const retryCapture={response:null};
      const retry=await base.fetchOddsApiIoConsensusBatch(env,capture429Fetch(fetchImpl,retryCapture),nowMs,candidatesInput);
      result={...retry,discovery:{...(retry?.discovery||{}),...selectedRecoveryMeta(),rateLimitRetry:{attempted:true,delayMs,maxWaitMs:ODDS_API_IO_MAX_RETRY_WAIT_MS,firstAttemptRateLimited:true,recovered:Array.isArray(retry?.events)&&retry.events.length>0,stillRateLimited:retry?.discovery?.rateLimited===true}}};
      if(Array.isArray(result?.events)&&result.events.length)await writeCache(env,result.events,nowMs);
      if(result?.discovery?.rateLimited===true)await persistOddsApiIoCooldown(env,retryCapture.response,nowMs);
    }else if(firstCapture.response){
      const cooldown=await persistOddsApiIoCooldown(env,firstCapture.response,nowMs);
      result={...result,discovery:{...(result.discovery||{}),rateLimitRetry:{attempted:false,delayMs:Number.isFinite(delayMs)?delayMs:null,maxWaitMs:ODDS_API_IO_MAX_RETRY_WAIT_MS,firstAttemptRateLimited:true,reason:'RESET_OUTSIDE_BOUNDED_WAIT'},persistentCooldown:cooldown}};
    }
  }
  if(result?.discovery?.rateLimited!==true && result?.discovery?.capabilityBlocked!==true)return result;
  const cached=await cachedEventsForCandidates(env,candidatesInput,nowMs);
  if(cached.length)return{...result,events:mergeCachedIntoCandidates(result,cached,candidatesInput),discovery:addRecoveryDiagnostics(result.discovery,cached.length,null)};
  const prioritizedCandidates=prioritizeBet365RecoveryCandidates(candidatesInput),fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs,prioritizedCandidates);
  const recoveryDiscovery=addRecoveryDiagnostics({...result.discovery,bet365RecoveryPrioritization:{mode:'complete_exact_line_peer_depth_then_kickoff',candidatesReceived:Array.isArray(candidatesInput)?candidatesInput.length:0,topPeerDepth:bet365RecoveryPeerDepth(prioritizedCandidates[0])}},0,fallback?.discovery||null);
  if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...result,events:fallback.events,discovery:recoveryDiscovery};}
  return{...result,discovery:recoveryDiscovery};
}

async function fetchBet365PrematchFeed(env={},fetchImpl=fetch,nowMs=Date.now()){
  const upstreamRateLimit=await knownUpstreamOddsApiIoRateLimit(env,nowMs);
  if(upstreamRateLimit){
    const cached=await readCache(env,nowMs);if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_known_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS,upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_known_odds_api_io_429',upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit}};}
    throw new Error('odds_api_io_http_429');
  }
  const capture={response:null};
  try{const result=await base.fetchBet365PrematchFeed(env,capture429Fetch(fetchImpl,capture),nowMs);if(Array.isArray(result?.events)&&result.events.length)await writeCache(env,result.events,nowMs);return result;}
  catch(error){
    if(clean(error?.message||error)!=='odds_api_io_http_429')throw error;
    await persistOddsApiIoCooldown(env,capture.response,nowMs);
    const cached=await readCache(env,nowMs);if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_odds_api_io_429'}};}
    throw error;
  }
}

module.exports={...base,BET365_REFERENCE_CACHE_KEY,BET365_REFERENCE_CACHE_TTL_SECONDS,PROVIDER_AUDIT_LAST_KEY,ODDS_API_IO_COOLDOWN_KEY,KNOWN_RATE_LIMIT_MAX_AGE_MS,ODDS_API_IO_MAX_RETRY_WAIT_MS,ODDS_API_IO_DEFAULT_RETRY_WAIT_MS,oddsApiIoRetryDelayMs,extractRateLimitContext,isDailyQuotaExhausted,nextUtcMidnightMs,capture429Fetch,readOddsApiIoCooldown,persistOddsApiIoCooldown,readCache,writeCache,mergeEvents,freshBet365Quote,lineAwarePeerBookmakerCount,bet365RecoveryPeerDepth,prioritizeBet365RecoveryCandidates,auditShowsOddsApiIoRateLimit,knownUpstreamOddsApiIoRateLimit,recoverConsensusWithoutOddsApiIo,selectedBatchFeed,fetchOddsApiIoConsensusBatch,fetchBet365PrematchFeed};