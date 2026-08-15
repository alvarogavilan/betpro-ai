from pathlib import Path

p = Path('src/ingestion/odds-api-io-bet365-resilient-adapter.js')
s = p.read_text()

old = """  if(upstreamRateLimit){
    const cached=await readCache(env,nowMs);if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_known_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS,upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_known_odds_api_io_429',upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit}};}
    throw new Error('odds_api_io_http_429');
  }"""
new = """  if(upstreamRateLimit){
    const scopedCandidates=Array.isArray(candidatesInput)?candidatesInput:[];
    const cached=scopedCandidates.length?await cachedEventsForCandidates(env,scopedCandidates,nowMs):await readCache(env,nowMs);
    if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_known_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS,upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit,candidatesScoped:scopedCandidates.length}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs,scopedCandidates.length?scopedCandidates:undefined);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_known_odds_api_io_429',upstreamRateLimitReused:true,oddsApiIoRequestSkipped:true,upstreamRateLimit,candidatesScoped:scopedCandidates.length}};}
    throw new Error('odds_api_io_http_429');
  }"""
if old not in s:
    raise SystemExit('known-429 recovery anchor not found')
s = s.replace(old, new, 1)

old2 = """    const cached=await readCache(env,nowMs);if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_odds_api_io_429'}};}"""
new2 = """    const scopedCandidates=Array.isArray(candidatesInput)?candidatesInput:[];
    const cached=scopedCandidates.length?await cachedEventsForCandidates(env,scopedCandidates,nowMs):await readCache(env,nowMs);
    if(cached.length)return{source:'odds-api-io-bet365-cache',fetchedAt:new Date(nowMs).toISOString(),events:cached,discovery:{mode:'fresh_bet365_reference_cache_after_429',recoveredEvents:cached.length,strictQuoteFreshnessMs:MAX_QUOTE_AGE_MS,candidatesScoped:scopedCandidates.length}};
    const fallback=await fetchApiFootballBet365Reference(env,fetchImpl,nowMs,scopedCandidates.length?scopedCandidates:undefined);
    if(Array.isArray(fallback?.events)&&fallback.events.length){await writeCache(env,fallback.events,nowMs);return{...fallback,discovery:{...(fallback.discovery||{}),mode:'api_football_fresh_bet365_after_odds_api_io_429',candidatesScoped:scopedCandidates.length}};}"""
if old2 not in s:
    raise SystemExit('fresh-429 recovery anchor not found')
s = s.replace(old2, new2, 1)
p.write_text(s)

w = Path('wrangler.toml')
t = w.read_text()
t = t.replace('bounded-recovery-cross-provider-v113-2026-08-15', 'scoped-known-429-recovery-v114-2026-08-15')
t = t.replace('2026-08-15-bounded-recovery-cross-provider-v113', '2026-08-15-scoped-known-429-recovery-v114')
w.write_text(t)
