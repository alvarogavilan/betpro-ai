const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');
const liveAdapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

const nowMs=Date.parse('2026-08-19T06:00:00.000Z');
const fixtures=[
  {fixtureId:201,homeTeam:'Real Betis Balompie',awayTeam:'Sevilla FC'},
  {fixtureId:202,homeTeam:'Valencia CF',awayTeam:'Villarreal CF'}
];
const events=[
  {id:'bet365-betis-sevilla',homeTeam:'Real Betis',awayTeam:'Sevilla'},
  {id:'bet365-valencia-villarreal',homeTeam:'Valencia',awayTeam:'Villarreal'}
];

test('known catalog cooldown starts payload processing in cache-only mode without another odds request',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  const cachedPayload={updatedAt:new Date(nowMs-30_000).toISOString(),bookmakers:{Bet365:[]}};
  await prefetch.writeCachedPayload(env,events[0].id,cachedPayload,nowMs-30_000);

  const originalFetchLiveCatalog=liveAdapter.fetchLiveCatalog;
  liveAdapter.fetchLiveCatalog=async()=>({
    events,
    cooldown:{reason:'ODDS_API_IO_RATE_LIMITED',resetAt:new Date(nowMs+60_000).toISOString()},
    suppressed:false,
    attempts:[{mode:'events_live',ok:true,count:2},{mode:'participant_search',ok:false,reason:'odds_api_io_http_429'}]
  });

  let networkCalls=0;
  try{
    const result=await prefetch.fetchBet365LivePayloads(env,fixtures,async()=>{
      networkCalls+=1;
      throw new Error('provider_request_must_not_run_during_known_catalog_cooldown');
    },nowMs,{maxOddsQueries:2});

    assert.equal(networkCalls,0);
    assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
    assert.equal(result.diagnostics.oddsQueryCount,0);
    assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,[]);
    assert.equal(result.diagnostics.payloadCache.hits,1);
    assert.equal(result.diagnostics.payloadCache.misses,1);

    const first=result.diagnostics.matches.find(row=>row.fixtureId===201);
    assert.equal(first?.matched,true);
    assert.equal(first?.bet365Payload,true);
    assert.equal(first?.cacheUsed,true);
    assert.equal(first?.quoteMode,'fresh_cache_after_rate_limit');
    assert.deepEqual(result.payloads['201'],cachedPayload);

    const second=result.diagnostics.matches.find(row=>row.fixtureId===202);
    assert.equal(second?.matched,true);
    assert.equal(second?.bet365Payload,false);
    assert.equal(second?.reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT');
    assert.equal(result.payloads['202'],undefined);
  }finally{
    liveAdapter.fetchLiveCatalog=originalFetchLiveCatalog;
  }
});
