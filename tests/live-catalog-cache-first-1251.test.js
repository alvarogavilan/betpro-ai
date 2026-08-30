const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function response(body,{ok=true,status=200}={}){
  return{ok,status,headers:{get:()=>null},json:async()=>body};
}

const nowMs=Date.parse('2026-08-30T13:30:00.000Z');
const fixtures=[
  {fixtureId:301,homeTeam:'Real Betis Balompie',awayTeam:'Sevilla FC'},
  {fixtureId:302,homeTeam:'Valencia CF',awayTeam:'Villarreal CF'}
];
const events=[
  {id:'bet365-betis-sevilla',startsAt:'2026-08-30T13:00:00.000Z',homeTeam:'Real Betis',awayTeam:'Sevilla'},
  {id:'bet365-valencia-villarreal',startsAt:'2026-08-30T13:05:00.000Z',homeTeam:'Valencia',awayTeam:'Villarreal'}
];
function cachedPayload(eventId){return{id:eventId,updatedAt:new Date(nowMs-30_000).toISOString(),bookmakers:{Bet365:[]}};}

async function seedPayloads(env,rows=events){
  for(const event of rows)await prefetch.writeCachedPayload(env,event.id,cachedPayload(event.id),nowMs-30_000);
}

test('fully covered plausible dedicated LIVE catalog skips provider catalog discovery',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  await prefetch.writeLiveCatalogCache(env,events,nowMs-60_000);
  await seedPayloads(env);

  let networkCalls=0;
  const result=await prefetch.fetchBet365LivePayloads(env,fixtures,async()=>{
    networkCalls+=1;
    throw new Error('network_must_not_run_when_identity_and_quotes_are_fresh');
  },nowMs,{maxOddsQueries:1});

  assert.equal(networkCalls,0);
  assert.equal(result.diagnostics.catalogAttempts.length,0);
  assert.equal(result.diagnostics.catalogCache?.used,true);
  assert.equal(result.diagnostics.catalogCache?.source,'dedicated_live_catalog');
  assert.equal(result.diagnostics.catalogCache?.reason,'FULL_FIXTURE_IDENTITY_CACHE');
  assert.equal(result.diagnostics.dedicatedCatalogCache?.used,true);
  assert.equal(result.diagnostics.payloadCache.hits,2);
  assert.equal(result.diagnostics.oddsQueryCount,0);
  assert.deepEqual(Object.keys(result.payloads),['301','302']);
});

test('partial dedicated LIVE catalog falls back to provider discovery for complete current coverage',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  await prefetch.writeLiveCatalogCache(env,[events[0]],nowMs-60_000);
  await seedPayloads(env);

  let eventCalls=0;
  let otherCalls=0;
  const result=await prefetch.fetchBet365LivePayloads(env,fixtures,async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/events'){
      eventCalls+=1;
      return response(events);
    }
    otherCalls+=1;
    throw new Error(`unexpected_${parsed.pathname}`);
  },nowMs,{maxOddsQueries:1});

  assert.equal(eventCalls,1);
  assert.equal(otherCalls,0);
  assert.equal(result.diagnostics.payloadCache.hits,2);
  assert.equal(result.diagnostics.oddsQueryCount,0);
  assert.equal(result.diagnostics.matches.every(row=>row.matched===true&&row.bet365Payload===true),true);
});

test('temporally implausible dedicated identity never suppresses provider discovery',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  const staleIdentity={...events[0],startsAt:'2026-08-29T13:00:00.000Z'};
  await prefetch.writeLiveCatalogCache(env,[staleIdentity],nowMs-60_000);
  await prefetch.writeCachedPayload(env,events[0].id,cachedPayload(events[0].id),nowMs-30_000);

  let eventCalls=0;
  const result=await prefetch.fetchBet365LivePayloads(env,[fixtures[0]],async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/events'){
      eventCalls+=1;
      return response([events[0]]);
    }
    throw new Error(`unexpected_${parsed.pathname}`);
  },nowMs,{maxOddsQueries:1});

  assert.equal(eventCalls,1);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(result.diagnostics.matches[0].bet365Payload,true);
  assert.equal(result.diagnostics.payloadCache.hits,1);
});

test('cache-first preserves active provider cooldown and never fetches a missing odds payload',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  await prefetch.writeLiveCatalogCache(env,[events[0]],nowMs-60_000);
  await kv.put(prefetch.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({
    until:new Date(nowMs+60_000).toISOString(),
    reason:'ODDS_API_IO_RATE_LIMITED',
    source:'retry-after'
  }));

  let networkCalls=0;
  const result=await prefetch.fetchBet365LivePayloads(env,[fixtures[0]],async()=>{
    networkCalls+=1;
    throw new Error('provider_request_must_be_suppressed_during_cooldown');
  },nowMs,{maxOddsQueries:1});

  assert.equal(networkCalls,0);
  assert.equal(result.diagnostics.suppressedByCooldown,true);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(result.diagnostics.catalogCache?.reason,'RATE_LIMIT_COOLDOWN_IDENTITY_CACHE');
  assert.equal(result.diagnostics.oddsQueryCount,0);
  assert.equal(result.diagnostics.payloadCache.misses,1);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(result.diagnostics.matches[0].bet365Payload,false);
  assert.equal(result.diagnostics.matches[0].reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING');
});
