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

test('a real payload older than the default TTL is still reused when the active cooldown outlasts that TTL',async()=>{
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
  assert.deepEqual(result.payloads['fixture-1'],payload);
  assert.equal(result.diagnostics.payloadCache.hits,1);
  assert.equal(result.diagnostics.payloadCache.misses,0);
  assert.equal(result.diagnostics.matches[0]?.bet365Payload,true);
  assert.equal(result.diagnostics.matches[0]?.cacheUsed,true);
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