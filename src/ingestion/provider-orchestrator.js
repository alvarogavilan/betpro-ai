const { PROVIDERS, fetchProviderFeed, providerStatus } = require('./provider-adapters');
const { fetchActiveTheOddsApiFootball } = require('./the-odds-api-active-football');
const bet365Adapter = require('./odds-api-io-bet365-adapter');
const { fetchBet365SeedFeed } = require('./bet365-seed-feed');
const { fetchApiFootballBet365Reference } = require('./api-football-bet365-reference');
const { buildGlobalPrematchFixtureUniverse, persistGlobalPrematchFixtureUniverse } = require('./global-prematch-fixture-universe');

const HEALTH = Object.freeze({ DISABLED:'DISABLED', NOT_CONFIGURED:'NOT_CONFIGURED', HEALTHY:'HEALTHY', DEGRADED:'DEGRADED', UNHEALTHY:'UNHEALTHY', RATE_LIMITED:'RATE_LIMITED', STALE:'STALE' });
const ERRORS = Object.freeze({ AUTH_ERROR:'AUTH_ERROR', RATE_LIMITED:'RATE_LIMITED', TIMEOUT:'TIMEOUT', NETWORK_ERROR:'NETWORK_ERROR', INVALID_RESPONSE:'INVALID_RESPONSE', EMPTY_RESPONSE:'EMPTY_RESPONSE', STALE_DATA:'STALE_DATA', PROVIDER_DISABLED:'PROVIDER_DISABLED', PROVIDER_NOT_CONFIGURED:'PROVIDER_NOT_CONFIGURED', BUDGET_EXHAUSTED:'BUDGET_EXHAUSTED', CROSS_REQUEST_IO_ERROR:'CROSS_REQUEST_IO_ERROR' });
const PROVIDER_META = Object.freeze({
  [PROVIDERS.generic]: { displayName:'Generic feed provider', priority:30, supportedSports:['football'], supportedMarkets:['match_winner','total_goals_over_2_5','both_teams_to_score'], supportsFixtures:true, supportsOdds:true, secretKeys:['BETPRO_FEED_PROVIDER_URL'], fallbackProviderIds:[] },
  [PROVIDERS.theOddsApi]: { displayName:'The Odds API', priority:10, supportedSports:['football'], supportedMarkets:['match_winner','total_goals_over_2_5'], supportsFixtures:true, supportsOdds:true, secretKeys:['BETPRO_THE_ODDS_API_KEY'], fallbackProviderIds:[PROVIDERS.apiFootball, PROVIDERS.generic] },
  [PROVIDERS.apiFootball]: { displayName:'API-Football / API-Sports', priority:20, supportedSports:['football'], supportedMarkets:['match_winner','total_goals_over_2_5','both_teams_to_score'], supportsFixtures:true, supportsOdds:true, secretKeys:['BETPRO_API_FOOTBALL_KEY','BETPRO_API_FOOTBALL_URL'], fallbackProviderIds:[PROVIDERS.theOddsApi, PROVIDERS.generic] }
});
function nowIso(){ return new Date().toISOString(); }
function n(v,d){ const x=Number(v); return Number.isFinite(x) ? x : d; }
function flag(v){ return v === true || String(v || '').toLowerCase() === 'true'; }
function explicitlyFalse(v){ return v === false || String(v || '').trim().toLowerCase() === 'false'; }
function activeDiscoveryEnabled(env={}){ return !!String(env.BETPRO_ODDS_API_IO_KEY||'').trim() || !explicitlyFalse(env.BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY); }
function csv(v){ return String(v || '').split(',').map(x=>x.trim()).filter(Boolean); }
function kv(env){ return env?.LIVE_KV || env?.BETPRO_MEMORY || null; }
function today(){ return new Date().toISOString().slice(0,10); }
function safeJson(v,f=null){ try{return JSON.parse(v);}catch(e){return f;} }
function redactText(value){ return String(value || '').replace(/(apiKey=)[^&\s]+/ig,'$1[REDACTED]').replace(/(x-apisports-key|authorization|token|key|secret)["'\s:=]+[^,"'\s}]+/ig,'$1=[REDACTED]').slice(0,300); }
function providerEnv(env, providerId){ return { ...env, BETPRO_FEED_PROVIDER: providerId, BETPRO_FEED_PROVIDER_ENABLED:'true' }; }
function guidedDiscoveryEnv(env={}, targetEvents=[]){
  if(!Array.isArray(targetEvents) || targetEvents.length===0) return env;
  return { ...env, BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'40' };
}
function canonicalFixtureTeam(value){ return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|fk|pfc)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' '); }
function fixtureTeamCompatible(left,right){
  const a=canonicalFixtureTeam(left), b=canonicalFixtureTeam(right);
  if(!a || !b) return false;
  if(a===b) return true;
  const aTokens=a.split(' ').filter(Boolean), bTokens=b.split(' ').filter(Boolean);
  const smaller=aTokens.length<=bTokens.length?aTokens:bTokens;
  const larger=new Set(aTokens.length<=bTokens.length?bTokens:aTokens);
  const distinctive=smaller.filter(token=>token.length>=5);
  return distinctive.length>0 && smaller.every(token=>larger.has(token));
}
function fixtureHome(event={}){ return event.homeTeam || event.home || event.fixture?.home || event.teams?.home?.name || ''; }
function fixtureAway(event={}){ return event.awayTeam || event.away || event.fixture?.away || event.teams?.away?.name || ''; }
function fixtureKickoff(event={}){ return Date.parse(event.kickoff || event.startTime || event.startsAt || event.commenceTime || event.fixture?.kickoff || event.fixture?.date || ''); }
function sameProviderFixture(left={}, right={}){
  const leftKickoff=fixtureKickoff(left), rightKickoff=fixtureKickoff(right);
  return fixtureTeamCompatible(fixtureHome(left),fixtureHome(right))
    && fixtureTeamCompatible(fixtureAway(left),fixtureAway(right))
    && Number.isFinite(leftKickoff) && Number.isFinite(rightKickoff)
    && Math.abs(leftKickoff-rightKickoff)<=10*60*1000;
}
// 2026-08-08 (issue #837): bookmaker+market+selection alone is not exact market identity --
// two quotes for the same bookmaker/market/selection but a different line or period (e.g. a
// -0.5 vs a -1.0 Asian Handicap, or first-half vs full-match) are DIFFERENT markets and must
// never collapse onto each other when merging The Odds API's peer events with odds-api.io's
// Bet365 reference. period/line are now part of the merge identity, matching the exact-identity
// requirement (fixture/market/selection/line/period) the rest of the pipeline already enforces.
function quoteIdentity(quote={}){ return [quote.bookmaker,quote.market,quote.selection,quote.period||'full_match',quote.line??''].map(value=>String(value??'').trim().toLowerCase()).join('|'); }
function mergeProviderEvents(primary=[], secondary=[]){
  const merged=Array.isArray(primary)?primary.map(event=>({ ...event, odds:Array.isArray(event?.odds)?[...event.odds]:[] })) : [];
  for(const event of (Array.isArray(secondary)?secondary:[])){
    const index=merged.findIndex(existing=>sameProviderFixture(existing,event));
    if(index<0){ merged.push(event); continue; }
    const quotes=new Map((Array.isArray(merged[index].odds)?merged[index].odds:[]).map(quote=>[quoteIdentity(quote),quote]));
    for(const quote of (Array.isArray(event?.odds)?event.odds:[])) quotes.set(quoteIdentity(quote),quote);
    merged[index]={ ...merged[index], odds:[...quotes.values()] };
  }
  return merged;
}
function consensusCandidates(activeEvents=[], targetEvents=[]){
  const active=Array.isArray(activeEvents)?activeEvents:[];
  return (Array.isArray(targetEvents)?targetEvents:[]).flatMap(target=>{
    const peer=active.find(event=>sameProviderFixture(event,target));
    return peer ? [{ ...target, odds:Array.isArray(peer.odds)?peer.odds:[] }] : [];
  });
}
function isConfigured(env, providerId){ return providerStatus(providerEnv(env, providerId)).configured; }
async function readUsage(env, providerId){ const store=kv(env); const key=`provider:quota:${today()}:${providerId}`; return { key, usage: store?.get ? { requests:0, successes:0, failures:0, timeouts:0, rateLimits:0, invalidResponses:0, estimatedCost:0, ...safeJson(await store.get(key), {}) } : { requests:0, successes:0, failures:0, timeouts:0, rateLimits:0, invalidResponses:0, estimatedCost:0 } }; }
async function writeUsage(env,key,usage){ const store=kv(env); if(store?.put) await store.put(key, JSON.stringify(usage), { expirationTtl: 60*60*48 }); }
async function audit(env,type,data){ const entry={ type, at:nowIso(), ...data }; const store=kv(env); if(store?.put){ await store.put('provider:audit:last', JSON.stringify(entry), { expirationTtl:60*60*24*30 }); await store.put(`provider:audit:${entry.at}:${Math.random().toString(36).slice(2)}`, JSON.stringify(entry), { expirationTtl:60*60*24*30 }); } return entry; }
function budget(env, providerId){ return n(env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_DAILY_BUDGET`], n(env.BETPRO_PROVIDER_DAILY_BUDGET, 50)); }
function cost(env, providerId){ return n(env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_REQUEST_COST`], n(env.BETPRO_PROVIDER_REQUEST_COST, 1)); }
async function providerRecord(env, providerId){ const meta=PROVIDER_META[providerId]; const enabled = flag(env.BETPRO_FEED_PROVIDER_ENABLED) && env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_DISABLED`] !== 'true'; const configured = isConfigured(env, providerId); const { usage } = await readUsage(env, providerId); let healthStatus = !enabled ? HEALTH.DISABLED : !configured ? HEALTH.NOT_CONFIGURED : usage.rateLimitedUntil && Date.parse(usage.rateLimitedUntil)>Date.now() ? HEALTH.RATE_LIMITED : usage.consecutiveFailures >= 3 ? HEALTH.UNHEALTHY : usage.consecutiveFailures > 0 ? HEALTH.DEGRADED : HEALTH.HEALTHY; return { providerId, displayName:meta.displayName, enabled, configured, priority:n(env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_PRIORITY`], meta.priority), supportedSports:meta.supportedSports, supportedMarkets:meta.supportedMarkets, supportsFixtures:meta.supportsFixtures, supportsOdds:meta.supportsOdds, timeoutMs:n(env.BETPRO_FEED_TIMEOUT_MS,3000), maxRetries:n(env.BETPRO_PROVIDER_MAX_RETRIES,1), freshnessWindowSeconds:n(env.BETPRO_PROVIDER_FRESHNESS_SECONDS,900), estimatedRequestCost:cost(env,providerId), dailyRequestBudget:budget(env,providerId), fallbackProviderIds:csv(env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_FALLBACKS`]).length?csv(env[`BETPRO_PROVIDER_${providerId.replace(/-/g,'_').toUpperCase()}_FALLBACKS`]):meta.fallbackProviderIds, lastSuccessAt:usage.lastSuccessAt||null, lastFailureAt:usage.lastFailureAt||null, consecutiveFailures:usage.consecutiveFailures||0, healthStatus, quota:{...usage, budget:budget(env,providerId), remaining:Math.max(0,budget(env,providerId)-(usage.estimatedCost||0)), resetAt:`${today()}T23:59:59.999Z`}, lastError:redactText(usage.lastError||'')||null }; }
async function registry(env={}){ const rows=[]; for(const id of Object.keys(PROVIDER_META)) rows.push(await providerRecord(env,id)); return rows.sort((a,b)=>a.priority-b.priority || a.providerId.localeCompare(b.providerId)); }
async function selectProvider(env={}, requested){ const rows=await registry(env); const wanted=requested && requested !== 'auto' ? rows.filter(r=>r.providerId===requested) : rows; return wanted.find(r=>r.enabled && r.configured && r.quota.remaining >= r.estimatedRequestCost && r.healthStatus !== HEALTH.RATE_LIMITED) || null; }
function classify(e){
  const m=String(e?.message||e||'').toLowerCase();
  // 2026-09-16 (real CEO report: "no he recibido nada hoy en premium/gratis/twitter" -- a full-day
  // production outage). Real evidence: a live diagnostic captured this exact provider attempt
  // failing with "Cannot perform I/O on behalf of a different request... (I/O type: SpanParent)",
  // a Cloudflare Workers runtime error already diagnosed once before, in a DIFFERENT module
  // (api-football-backpressure.js's own module-level pacing queue, fixed there via QUEUE_STALE_MS)
  // -- it fires when a pending Promise/stream created under one invocation's request context is
  // still referenced by a LATER, separate invocation. Here it fell through to the generic
  // NETWORK_ERROR bucket, indistinguishable from a real connectivity failure, which is exactly why
  // a genuine, real, same-day production outage produced an empty rejectionReasons list -- nobody
  // could see WHY every provider failed. Classifying it distinctly does not fix the underlying
  // cross-invocation reuse (that requires finding and fixing whichever caller is holding a stale
  // I/O object across scheduled() ticks -- a different, deeper fix), but it makes the next
  // occurrence immediately diagnosable instead of silently indistinguishable from a network blip.
  if(m.includes('i/o on behalf of a different request')||m.includes('spanparent')) return ERRORS.CROSS_REQUEST_IO_ERROR;
  if(e?.name==='AbortError'||m.includes('timeout')||m.includes('abort')) return ERRORS.TIMEOUT;
  if(m.includes('401')||m.includes('403')||m.includes('auth')||m.includes('unauthorized')) return ERRORS.AUTH_ERROR;
  if(m.includes('429')||m.includes('rate')||m.includes('too many requests')||m.includes('requests per minute')||m.includes('limit of requests')) return ERRORS.RATE_LIMITED;
  if(m.includes('empty')||m.includes('consensus_insufficient')) return ERRORS.EMPTY_RESPONSE;
  if(m.includes('stale')) return ERRORS.STALE_DATA;
  if(m.includes('invalid')||m.includes('json')) return ERRORS.INVALID_RESPONSE;
  if(m.includes('missing_env')||m.includes('not_configured')) return ERRORS.PROVIDER_NOT_CONFIGURED;
  return ERRORS.NETWORK_ERROR;
}
function freshness(raw, windowSeconds){ const now=Date.now(); const ages=[]; let accepted=0, stale=0, markets=0, discarded=0; for(const ev of (Array.isArray(raw?.events)?raw.events:[])){ for(const q of (Array.isArray(ev.odds)?ev.odds:[])){ markets++; const t=Date.parse(q.timestamp||raw.fetchedAt); if(Number.isFinite(t)){ const age=Math.max(0,Math.round((now-t)/1000)); ages.push(age); if(age<=windowSeconds) accepted++; else stale++; } else discarded++; } } return { minQuoteAgeSeconds:ages.length?Math.min(...ages):null, maxQuoteAgeSeconds:ages.length?Math.max(...ages):null, marketsAccepted:accepted, marketsDiscarded:discarded+stale, staleEvents:stale, eventsAccepted:(raw?.events||[]).length, windowSeconds }; }
async function mark(env, providerId, outcome, errorType, message){ const {key,usage}=await readUsage(env,providerId); usage.requests++; usage.estimatedCost=(usage.estimatedCost||0)+cost(env,providerId); if(outcome==='success'){ usage.successes++; usage.consecutiveFailures=0; usage.lastSuccessAt=nowIso(); } else { usage.failures++; usage.consecutiveFailures=(usage.consecutiveFailures||0)+1; usage.lastFailureAt=nowIso(); usage.lastError=redactText(message||errorType); if(errorType===ERRORS.TIMEOUT) usage.timeouts++; if(errorType===ERRORS.RATE_LIMITED){ usage.rateLimits++; usage.rateLimitedUntil=new Date(Date.now()+60_000).toISOString(); } if(errorType===ERRORS.INVALID_RESPONSE) usage.invalidResponses++; } await writeUsage(env,key,usage); return usage; }
function runtimeDiagnostics(raw={}, enabled=true){
  const fallback=raw.discoveryFallback||null;
  const discoveryMode=raw.discovery?.mode;
  return {
    enabled,
    mode:fallback?.used?'legacy_fallback':discoveryMode|| (raw.discovery?'active_football':'configured_provider_url'),
    fallback:fallback?{used:true,reason:redactText(fallback.reason),mode:fallback.mode||'legacy_configured_url'}:{used:false,reason:null,mode:null},
    discovery:raw.discovery||null,
    primaryDiscovery:raw.primaryDiscovery||null,
    bet365ReferenceCatalog:raw.bet365ReferenceCatalog||null
  };
}
function activeDiscoveryFailure(raw={}){
  const diagnostics=runtimeDiagnostics(raw,true);
  const seed=raw?.discovery?.bet365Seed||null;
  const consensus=seed?.consensus||raw?.discovery?.consensus||null;
  let code='active_discovery_empty_response';
  if(seed?.referenceRateLimited===true || consensus?.rateLimited===true || String(seed?.mode||'').includes('rate_limited')) code='odds_api_io_http_429';
  else if(consensus?.capabilityBlocked===true || String(seed?.mode||'').includes('capability_blocked')) code='odds_api_io_http_403';
  else if(seed && Number(seed.eventsAccepted||0)===0) code='bet365_consensus_insufficient';
  const error=new Error(code);
  error.runtimeDiagnostics=diagnostics;
  error.discovery=diagnostics.discovery;
  error.bet365ReferenceCatalog=diagnostics.bet365ReferenceCatalog;
  return error;
}
// 2026-08-08 (issue #837, CEO directive): real evidence (bet365-the-odds-api-peer-test run,
// 2026-08-08T07:17Z) showed a live odds-api.io 429 on the FIRST call this function ever makes
// (fetchBet365PrematchEvents, the Bet365 reference catalog) aborting the entire function via
// rethrowRateLimit -- so The Odds API's own real, independent discovery
// (fetchActiveTheOddsApiFootball, which needs nothing from odds-api.io beyond an optional
// targetEvents hint for sport-priority scoring) never even ran. The Odds API's peer-bookmaker
// capability was never actually broken; it was never tried.
//
// Fix: odds-api.io failures at ANY of the three points below (the Bet365 catalog fetch, the
// exact-price consensus fetch, or the per-event seed fetch) are now recorded but never rethrown
// -- The Odds API's discovery always proceeds, with or without a Bet365-guided target list, and
// always returns whatever real peer events it found. Bet365 stays mandatory: when no Bet365
// reference could be joined this cycle, these events simply carry no Bet365 quote, and the
// existing, unchanged crossProviderCoverage({required:true}) gate in feed-pipeline.js correctly
// rejects them (BET365_REFERENCE_NOT_COVERED) rather than ever treating a peer-only event as a
// valid candidate -- The Odds API is never a substitute for Bet365, only a peer completor.
async function activeDiscoveryFeed(runtimeEnv, fetchImpl){
  const nowMs=Date.now();
  let targetEvents=[], bet365ReferenceError=null;
  if(String(runtimeEnv.BETPRO_ODDS_API_IO_KEY||'').trim()){
    try{ targetEvents=await bet365Adapter.fetchBet365PrematchEvents(runtimeEnv,fetchImpl,nowMs); }
    catch(error){ bet365ReferenceError=String(error?.message||error); }
  }
  const discoveryEnv=guidedDiscoveryEnv(runtimeEnv,targetEvents);
  const active=await fetchActiveTheOddsApiFootball(discoveryEnv,fetchImpl,nowMs,targetEvents);
  const oddsCandidates=consensusCandidates(active?.events,targetEvents);
  const eventOnlyCandidates=consensusCandidates(active?.eventCandidates,targetEvents);
  const candidates=oddsCandidates.length?oddsCandidates:eventOnlyCandidates;
  active.discovery={ ...(active.discovery||{}), consensusCandidateSource:oddsCandidates.length?'active_odds':'event_only', eventOnlyConsensusCandidates:eventOnlyCandidates.length };
  if(candidates.length>0){
    try{
      const consensus=await bet365Adapter.fetchOddsApiIoConsensusFeed(runtimeEnv,fetchImpl,nowMs,candidates);
      const consensusDiscovery=consensus?.discovery||null;
      active.discovery={ ...(active.discovery||{}), consensus:consensusDiscovery, consensusCandidates:candidates.length, consensusEventsReceived:Array.isArray(consensus?.events)?consensus.events.length:0, consensusEventsAdded:0, consensusEventsMerged:0 };
      if(Array.isArray(consensus?.events) && consensus.events.length){
        const activeEvents=Array.isArray(active?.events)?active.events:[];
        const mergedEvents=mergeProviderEvents(activeEvents,consensus.events);
        const added=Math.max(0,mergedEvents.length-activeEvents.length);
        const merged=Math.max(0,consensus.events.length-added);
        active.discovery.consensusEventsAdded=added;
        active.discovery.consensusEventsMerged=merged;
        active.events=mergedEvents;
        active.discovery.mode=oddsCandidates.length?'active_consensus_plus_bet365_reference':'event_only_multi_bookmaker_consensus';
      } else if(consensusDiscovery?.capabilityBlocked===true){
        try{
          const seed=await fetchBet365SeedFeed(runtimeEnv,fetchImpl,nowMs,candidates,{skipConsensus:true,consensusDiscovery});
          active.discovery.bet365Seed=seed.discovery;
          if(Array.isArray(seed.events) && seed.events.length){
            const activeEvents=Array.isArray(active?.events)?active.events:[];
            active.events=mergeProviderEvents(activeEvents,seed.events);
            active.discovery.mode='event_only_bet365_reference_after_consensus_capability_blocked';
            active.discovery.bet365SeedEventsAdded=Math.max(0,active.events.length-activeEvents.length);
          }
        }catch(seedError){
          active.discovery.bet365SeedError=redactText(seedError?.message||seedError);
        }
      }
    }catch(error){
      active.discovery={ ...(active.discovery||{}), consensusCandidates:candidates.length, consensusAugmentationError:redactText(error?.message||error) };
    }
  } else if(targetEvents.length>0){
    active.discovery={ ...(active.discovery||{}), consensusCandidates:0, consensusEventsReceived:0, consensusEventsAdded:0, consensusEventsMerged:0 };
    try{
      const seed=await fetchBet365SeedFeed(runtimeEnv,fetchImpl,nowMs,targetEvents);
      active.discovery.bet365Seed=seed.discovery;
      if(Array.isArray(seed.events) && seed.events.length){
        const activeEvents=Array.isArray(active?.events)?active.events:[];
        active.events=mergeProviderEvents(activeEvents,seed.events);
        active.discovery.mode='bet365_reference_seed_after_empty_contextual_discovery';
        active.discovery.bet365SeedEventsAdded=Math.max(0,active.events.length-activeEvents.length);
      }
    }catch(error){
      active.discovery.bet365SeedError=redactText(error?.message||error);
    }
  } else if(String(runtimeEnv.BETPRO_API_FOOTBALL_KEY||'').trim() && Array.isArray(active?.events) && active.events.length>0){
    // 2026-08-10 (issue #837, CEO directive): when odds-api.io delivers no Bet365 catalog at all
    // this cycle (missing key, 429, or an empty real response -- targetEvents.length===0 here
    // either way) and The Odds API already found real peer fixtures on its own, API-Football's
    // own real Bet365-only universe scan (fetchApiFootballBet365Reference with candidates=[],
    // already used elsewhere in the codebase, unchanged MAX_QUOTE_AGE_MS=900000 freshness gate)
    // becomes the Bet365-first seed instead. mergeProviderEvents keeps The Odds API's own peer
    // odds (primary) and only adds matching API-Football Bet365 quotes via quoteIdentity dedup --
    // an API-Football event with no exact fixture match in The Odds API is appended standalone
    // (Bet365-only, no peers) and is naturally rejected downstream for insufficient bookmakers,
    // never fabricated or force-mixed into an unrelated fixture.
    active.discovery={ ...(active.discovery||{}), consensusCandidates:0, consensusEventsReceived:0, consensusEventsAdded:0, consensusEventsMerged:0 };
    try{
      const apiFootballSeed=await fetchApiFootballBet365Reference(runtimeEnv,fetchImpl,nowMs,[]);
      const apiFootballEvents=Array.isArray(apiFootballSeed?.events)?apiFootballSeed.events:[];
      active.discovery.apiFootballBet365Seed=apiFootballSeed?.discovery||null;
      if(apiFootballEvents.length){
        const activeEvents=Array.isArray(active?.events)?active.events:[];
        const mergedEvents=mergeProviderEvents(activeEvents,apiFootballEvents);
        const added=Math.max(0,mergedEvents.length-activeEvents.length);
        const merged=Math.max(0,apiFootballEvents.length-added);
        active.events=mergedEvents;
        active.discovery.mode='api_football_bet365_seed_after_odds_api_io_unavailable';
        active.discovery.apiFootballBet365SeedEventsAdded=added;
        active.discovery.apiFootballBet365SeedEventsMerged=merged;
      }
    }catch(error){
      active.discovery.apiFootballBet365SeedError=redactText(error?.message||error);
    }
  }
  active.bet365ReferenceCatalog={ events:targetEvents.length, error:bet365ReferenceError };
  // P0 2026-09-10 (issue #1453): aggregates fixtures already discovered this cycle -- including
  // CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS rows, which never get a priced request but must not
  // become invisible -- into the real fixture universe + per-cycle telemetry. Zero new provider
  // calls; purely additive to the existing discovery response.
  active.globalFixtureUniverse=buildGlobalPrematchFixtureUniverse(active);
  // Persists firstSeenAt/lastSeenAt per fixture (issue #1453 requirement 3). Never allowed to
  // affect the discovery result itself -- a KV outage or a test env without LIVE_KV must never
  // change what this function returns.
  await persistGlobalPrematchFixtureUniverse(runtimeEnv,active.globalFixtureUniverse,nowMs).catch(()=>null);
  return active;
}
async function theOddsApiRuntimeFeed(runtimeEnv, fetchImpl){
  const enabled=activeDiscoveryEnabled(runtimeEnv);
  if(!enabled){
    const legacy=await fetchProviderFeed(runtimeEnv,fetchImpl);
    legacy.runtimeDiagnostics=runtimeDiagnostics(legacy,false);
    return legacy;
  }
  try{
    const raw=await activeDiscoveryFeed(runtimeEnv,fetchImpl);
    if(Array.isArray(raw?.events) && raw.events.length){ raw.runtimeDiagnostics=runtimeDiagnostics(raw,true); return raw; }
    throw activeDiscoveryFailure(raw);
  }catch(error){
    if(!String(runtimeEnv.BETPRO_THE_ODDS_API_URL||'').trim()) throw error;
    const legacy=await fetchProviderFeed(runtimeEnv,fetchImpl);
    legacy.discoveryFallback={ used:true, reason:redactText(error?.message||error), mode:'legacy_configured_url' };
    legacy.runtimeDiagnostics=runtimeDiagnostics(legacy,true);
    return legacy;
  }
}
function selectableProvider(row,tried=new Set()){
  return row && !tried.has(row.providerId) && row.enabled && row.configured && row.quota.remaining >= row.estimatedRequestCost && row.healthStatus !== HEALTH.RATE_LIMITED;
}
async function orchestrateProviderFetch({ env={}, requestedProvider='auto', allowRemote=false, fetchImpl=fetch }={}){ const startedAt=nowIso(); const attempts=[]; if(!allowRemote) return { ok:false, blocked:true, errorType:'REMOTE_NOT_CONFIRMED', selectedProvider:null, attempts, raw:null, startedAt, completedAt:nowIso(), fallbackUsed:false };
  let selected=await selectProvider(env,requestedProvider); const tried=new Set(); let fallbackUsed=false;
  if(!selected && requestedProvider && requestedProvider !== 'auto'){
    const rows=await registry(env);
    const requested=rows.find(row=>row.providerId===requestedProvider);
    if(requested?.healthStatus===HEALTH.RATE_LIMITED){
      tried.add(requested.providerId);
      const ids=requested.fallbackProviderIds||[];
      selected=rows.find(row=>ids.includes(row.providerId)&&selectableProvider(row,tried)) || null;
      fallbackUsed=fallbackUsed||!!selected;
    }
  }
  while(selected && !tried.has(selected.providerId)){ tried.add(selected.providerId); const attempt={ providerId:selected.providerId, startedAt:nowIso() }; await audit(env,'provider_attempt_started',{providerId:selected.providerId}); try{ const runtimeEnv=providerEnv(env,selected.providerId); const raw=selected.providerId===PROVIDERS.theOddsApi ? await theOddsApiRuntimeFeed(runtimeEnv,fetchImpl) : await fetchProviderFeed(runtimeEnv,fetchImpl); if(!Array.isArray(raw?.events)||raw.events.length===0) throw new Error('provider_empty_response');
    // 2026-08-07 (issue #837): a provider-level all-or-nothing freshness gate used to throw
    // 'provider_stale_data' -- discarding this ENTIRE valid HTTP response, real fixtures included
    // -- the instant zero quotes in the whole feed happened to be <=freshnessWindowSeconds old.
    // Real evidence (production-pick-truth-run 21:29:02Z, 20 consecutive api-football failures)
    // showed this firing on a genuinely successful fetch: API-Football's own row.update reflects
    // each bookmaker's real last-reprice time, which routinely exceeds the 900s window for markets
    // that simply haven't moved -- that is normal market behavior, not stale/wrong data. The
    // authoritative, correctly-scoped freshness gate already exists per-quote in feed-pipeline.js's
    // buildMarketConsensus() (MAX_QUOTE_AGE_MS, unchanged) -- a stale quote there is rejected and
    // never counts toward MIN_VALID_BOOKMAKERS, while a fresh quote counts normally, exactly as
    // before. This orchestrator-level gate only decided whether the PROVIDER was worth selecting at
    // all; it must never re-decide per-quote freshness a second time, at the wrong granularity, by
    // throwing away real fixtures that a later, correct, per-quote gate is fully equipped to filter.
    const fresh=freshness(raw, selected.freshnessWindowSeconds); attempt.freshness=fresh; attempt.ok=true; attempt.completedAt=nowIso(); if(selected.providerId===PROVIDERS.theOddsApi) attempt.runtimeDiagnostics=raw.runtimeDiagnostics||runtimeDiagnostics(raw,activeDiscoveryEnabled(runtimeEnv)); attempts.push(attempt); await mark(env,selected.providerId,'success'); await audit(env,'provider_attempt_completed',{providerId:selected.providerId, ok:true, runtimeDiagnostics:attempt.runtimeDiagnostics||null}); return { ok:true, blocked:false, selectedProvider:selected.providerId, requestedProvider, fallbackUsed, attempts, raw, freshness:fresh, providerHealth:await registry(env), startedAt, completedAt:nowIso() }; } catch(e){ const errorType=classify(e); attempt.ok=false; attempt.errorType=errorType; attempt.error=redactText(e?.message||e); if(e?.runtimeDiagnostics) attempt.runtimeDiagnostics=e.runtimeDiagnostics; attempt.completedAt=nowIso(); attempts.push(attempt); await mark(env,selected.providerId,'failure',errorType,e?.message||e); await audit(env,'provider_attempt_completed',{providerId:selected.providerId, ok:false, errorType, error:attempt.error, runtimeDiagnostics:attempt.runtimeDiagnostics||null}); const ids=selected.fallbackProviderIds||[]; const rows=await registry(env); selected=rows.find(row=>ids.includes(row.providerId)&&selectableProvider(row,tried)) || null; fallbackUsed=fallbackUsed||!!selected; } }
  const lastDiagnostics=[...attempts].reverse().find(attempt=>attempt.runtimeDiagnostics)?.runtimeDiagnostics||null;
  // 2026-09-16 (real CEO report, full-day outage): every failed attempt already records a real,
  // specific providerId+errorType+redacted message -- none of that ever reached the operator-facing
  // telemetry (pick-lane-operational-status-base.js's rejectionEntries() reads
  // feedResult.rejectionReasons, which this result never set, so a real ALL_PROVIDERS_FAILED day
  // always rendered an empty rejection list with no way to tell WHY). Surfacing the real per-attempt
  // reasons here is a pure visibility fix -- it changes nothing about which provider is selected or
  // how failures are handled, it only stops throwing away evidence that already existed.
  const rejectionReasons={};for(const attempt of attempts){if(attempt.ok)continue;const key=`${attempt.providerId}:${attempt.errorType}`;rejectionReasons[key]=(rejectionReasons[key]||0)+1;}
  return { ok:false, blocked:true, errorType:'ALL_PROVIDERS_FAILED', requestedProvider, selectedProvider:null, fallbackUsed, attempts, rejectionReasons, raw:{source:'blocked',fetchedAt:nowIso(),events:[],runtimeDiagnostics:lastDiagnostics}, providerHealth:await registry(env), startedAt, completedAt:nowIso() };
}
module.exports={ HEALTH, ERRORS, registry, selectProvider, orchestrateProviderFetch, redactText, freshness, activeDiscoveryFeed, activeDiscoveryEnabled, theOddsApiRuntimeFeed, runtimeDiagnostics, activeDiscoveryFailure, guidedDiscoveryEnv, canonicalFixtureTeam, fixtureTeamCompatible, sameProviderFixture, mergeProviderEvents, consensusCandidates, quoteIdentity };