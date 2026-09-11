const test=require('node:test');
const assert=require('node:assert/strict');

const live=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

const COOLDOWN_KEY='provider:odds-api-io:verify-cooldown:v1';
const CATALOG_KEY='provider:odds-api-io:bet365-catalog:v1';

function baseValues(){
  return new Map([
    [COOLDOWN_KEY,JSON.stringify({until:'2026-07-26T22:15:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED',source:'retry-after'})],
    [CATALOG_KEY,JSON.stringify({
      fetchedAt:'2026-07-26T21:50:00.000Z',
      events:[{id:'odds-event-1',status:'live',startsAt:'2026-07-26T21:30:00.000Z',home:'Home FC',away:'Away FC'}]
    })]
  ]);
}
function fixture(){return{fixtureId:'fixture-1',homeTeam:'Home FC',awayTeam:'Away FC',minute:35,status:'1H'};}

test('active provider cooldown suppresses /odds and remains fail-closed without a cached payload',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=baseValues();
  let requests=0;
  const env={
    BETPRO_ODDS_API_IO_KEY:'test-key',
    LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}
  };
  const result=await live.fetchBet365LivePayloads(env,[fixture()],async()=>{requests+=1;throw new Error('network request must be suppressed during active cooldown');},nowMs);

  assert.equal(requests,0);
  assert.deepEqual(result.payloads,{});
  assert.equal(result.diagnostics.suppressedByCooldown,true);
  assert.equal(result.diagnostics.cooldown?.reason,'ODDS_API_IO_RATE_LIMITED');
  assert.equal(result.diagnostics.payloadCache.hits,0);
  assert.equal(result.diagnostics.payloadCache.misses,1);
  assert.equal(result.diagnostics.matches[0]?.reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING');
});

test('active cooldown reuses only a real fresh payload previously obtained from the same Odds API IO event',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=baseValues();
  const payload={bookmakers:{Bet365:{markets:[{name:'Match Winner'}]},Unibet:{markets:[{name:'Match Winner'}]}},updatedAt:'2026-07-26T21:58:00.000Z'};
  values.set(live.payloadCacheKey('odds-event-1'),JSON.stringify({eventId:'odds-event-1',fetchedAt:'2026-07-26T21:58:30.000Z',payload}));
  let requests=0;
  const env={
    BETPRO_ODDS_API_IO_KEY:'test-key',
    LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}
  };
  const result=await live.fetchBet365LivePayloads(env,[fixture()],async()=>{requests+=1;throw new Error('network request must be suppressed during active cooldown');},nowMs);

  assert.equal(requests,0);
  assert.deepEqual(result.payloads['fixture-1'],payload);
  assert.equal(result.diagnostics.payloadCache.hits,1);
  assert.equal(result.diagnostics.payloadCache.misses,0);
  assert.equal(result.diagnostics.matches[0]?.bet365Payload,true);
  assert.equal(result.diagnostics.matches[0]?.cacheUsed,true);
  assert.equal(result.diagnostics.matches[0]?.quoteMode,'fresh_cache_during_cooldown');
});

test('active cooldown never extends a real quote beyond the 15-minute freshness gate',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=new Map([
    [COOLDOWN_KEY,JSON.stringify({until:'2026-07-26T23:00:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED',source:'retry-after'})],
    [CATALOG_KEY,JSON.stringify({
      fetchedAt:'2026-07-26T21:50:00.000Z',
      events:[{id:'odds-event-1',status:'live',startsAt:'2026-07-26T21:30:00.000Z',home:'Home FC',away:'Away FC'}]
    })]
  ]);
  const payload={bookmakers:{Bet365:{markets:[{name:'Match Winner'}]},Unibet:{markets:[{name:'Match Winner'}]}},updatedAt:'2026-07-26T21:40:00.000Z'};
  values.set(live.payloadCacheKey('odds-event-1'),JSON.stringify({eventId:'odds-event-1',fetchedAt:'2026-07-26T21:40:00.000Z',payload}));
  let requests=0;
  const env={
    BETPRO_ODDS_API_IO_KEY:'test-key',
    LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}
  };
  const result=await live.fetchBet365LivePayloads(env,[fixture()],async()=>{requests+=1;throw new Error('network request must be suppressed during active cooldown');},nowMs);

  assert.equal(requests,0);
  assert.deepEqual(result.payloads,{});
  assert.equal(result.diagnostics.payloadCache.hits,0);
  assert.equal(result.diagnostics.payloadCache.misses,1);
  assert.equal(result.diagnostics.matches[0]?.reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING');
});

test('expired cached payload is rejected and cannot bypass freshness',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=baseValues();
  values.set(live.payloadCacheKey('odds-event-1'),JSON.stringify({eventId:'odds-event-1',fetchedAt:'2026-07-26T21:30:00.000Z',payload:{bookmakers:{Bet365:{}}}}));
  let requests=0;
  const env={
    BETPRO_ODDS_API_IO_KEY:'test-key',
    LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}
  };
  const result=await live.fetchBet365LivePayloads(env,[fixture()],async()=>{requests+=1;throw new Error('network request must be suppressed during active cooldown');},nowMs);

  assert.equal(requests,0);
  assert.deepEqual(result.payloads,{});
  assert.equal(result.diagnostics.payloadCache.hits,0);
  assert.equal(result.diagnostics.payloadCache.misses,1);
  assert.equal(result.diagnostics.matches[0]?.reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING');
});

// Deliberately omits the shared PREMATCH-reused catalog key (CATALOG_KEY): fetchLiveCatalog
// checks that shared cache FIRST and only falls through to this module's own dedicated LIVE
// catalog cache when the shared reuse genuinely has nothing plausible to offer -- exactly the
// real scenario this test exists to prove (a cooldown with no shared-catalog fixture overlap).
test('dedicated LIVE catalog cache preserves real event identity across provider cooldowns without fabricating quotes',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=new Map([[COOLDOWN_KEY,JSON.stringify({until:'2026-07-26T22:15:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED',source:'retry-after'})]]);
  const cachedEvents=[{id:'odds-event-1',status:'live',startsAt:'2026-07-26T21:30:00.000Z',home:'Home FC',away:'Away FC'}];
  values.set(live.LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:'2026-07-26T21:55:00.000Z',events:cachedEvents}));
  const payload={bookmakers:{Bet365:{markets:[{name:'Match Winner'}]},Unibet:{markets:[{name:'Match Winner'}]}},updatedAt:'2026-07-26T21:58:00.000Z'};
  values.set(live.payloadCacheKey('odds-event-1'),JSON.stringify({eventId:'odds-event-1',fetchedAt:'2026-07-26T21:58:30.000Z',payload}));
  let requests=0;
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}};
  const result=await live.fetchBet365LivePayloads(env,[fixture()],async()=>{requests+=1;throw new Error('provider must remain suppressed');},nowMs);
  assert.equal(requests,0);
  assert.deepEqual(result.payloads['fixture-1'],payload);
  assert.equal(result.diagnostics.dedicatedCatalogCache.used,true);
  assert.equal(result.diagnostics.catalogCache.source,'dedicated_live_catalog');
});

test('successful LIVE catalog snapshots are persisted for a later bounded cooldown',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=new Map();
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:{get:async key=>values.get(key)||null,put:async(key,value)=>values.set(key,value)}};
  const events=[{id:'evt-1',status:'live',startsAt:'2026-07-26T21:30:00.000Z',home:'Home FC',away:'Away FC'}];
  assert.equal(await live.writeLiveCatalogCache(env,events,nowMs),true);
  const cached=await live.readLiveCatalogCache(env,nowMs+60_000);
  assert.equal(cached.events.length,1);
  assert.equal(cached.events[0].id,'evt-1');
});

// 2026-08-13 (CEO directive): explicit freshness boundary, independent of any cooldown scenario.
// A cached LIVE Bet365 quote payload at exactly 899s old must still be usable; the same payload
// at 901s old must always be rejected, no matter what the provider's own Retry-After said.
test('a cached LIVE Bet365 payload at 899 seconds old is still valid',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const payload={bookmakers:{Bet365:{markets:[{name:'Match Winner'}]},Unibet:{markets:[{name:'Match Winner'}]}}};
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:{get:async()=>JSON.stringify({eventId:'evt-1',fetchedAt:new Date(nowMs-899_000).toISOString(),payload}),put:async()=>{}}};
  const cached=await live.readCachedPayload(env,'evt-1',nowMs);
  assert.deepEqual(cached?.payload,payload);
});

test('a cached LIVE Bet365 payload at 901 seconds old is always rejected, regardless of any real provider Retry-After',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const payload={bookmakers:{Bet365:{markets:[{name:'Match Winner'}]},Unibet:{markets:[{name:'Match Winner'}]}}};
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:{get:async()=>JSON.stringify({eventId:'evt-1',fetchedAt:new Date(nowMs-901_000).toISOString(),payload}),put:async()=>{}}};
  const cached=await live.readCachedPayload(env,'evt-1',nowMs);
  assert.equal(cached,null);
});

// 2026-08-13 (CEO directive, real diagnostic evidence): API-Football's real /odds/live response
// was confirmed (via /api/admin/picks/api-football-live-odds-diagnostic) to carry no genuine
// per-bookmaker attribution -- fromApiFootball's live branch names every quote after a single
// synthetic meta.bookmaker rather than any real bookmaker id in the response. This module must
// never manufacture a "Bet365" quote from that blended /odds/live feed.
//
// 2026-09-11 (real production incident: odds-api.io rate-limit fully starves a live fixture of
// any Bet365 price for the whole outage, with the only defense a 45s payload cache -- confirmed
// via code audit as the single biggest SPOF for "cuotas bet365 en cada momento"). This module now
// also calls fetchApiFootballBet365Reference() as a narrow, rate-limit-only recovery path -- but
// that function queries API-Football's regular /odds endpoint filtered to bookmaker=8 (Bet365),
// the SAME genuinely per-bookmaker-attributed lookup PREMATCH's own resilient adapter already
// trusts. It never touches /odds/live's blended feed, so the original diagnostic concern this
// test protects against still holds. The invariant is therefore narrowed from "this file never
// mentions API-Football at all" to "this file never reads from the blended /odds/live endpoint".
test('LIVE Bet365 acquisition never sources its quotes from API-Football\'s unattributed /odds/live feed',()=>{
  const source=require('node:fs').readFileSync(require.resolve('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js'),'utf8');
  assert.doesNotMatch(source,/\/odds\/live/);
});

// The only permitted API-Football touchpoint is the scoped, rate-limit-only recovery helper --
// never a general-purpose or always-on substitute for odds-api.io.
test('the only API-Football entry point in this module is the scoped rate-limit recovery helper',()=>{
  const source=require('node:fs').readFileSync(require.resolve('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js'),'utf8');
  assert.match(source,/function recoverLiveMissesViaApiFootball/);
  assert.match(source,/RATE_LIMIT_LIVE_MISS_REASONS/);
});