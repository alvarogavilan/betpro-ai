const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');
const liveAdapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

const nowMs=Date.parse('2026-08-19T05:00:00.000Z');
const fixture={fixtureId:101,homeTeam:'Real Betis Balompie',awayTeam:'Sevilla FC'};
const matchingEvent={id:'bet365-betis-sevilla',homeTeam:'Real Betis',awayTeam:'Sevilla'};
const unrelatedEvent={id:'bet365-unrelated',homeTeam:'Inter Miami',awayTeam:'Orlando City'};

test('preserves and reuses a relevant dedicated LIVE catalog when a partial unrelated catalog carries cooldown',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const previousFetchedAt=new Date(nowMs-60_000).toISOString();
  await kv.put(prefetch.LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:previousFetchedAt,events:[matchingEvent]}));

  const resolved=await prefetch.resolveLiveCatalogForMatching(
    env,
    [fixture],
    {events:[unrelatedEvent],cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'},suppressed:false,attempts:[]},
    nowMs
  );

  assert.equal(resolved.fetchedCatalogRelevant,false);
  assert.equal(resolved.dedicatedCatalogCache?.events?.[0]?.id,matchingEvent.id);
  assert.equal(resolved.catalog.events[0].id,matchingEvent.id);
  assert.equal(resolved.catalog.cache?.used,true);
  assert.equal(resolved.catalog.cache?.source,'dedicated_live_catalog');
  assert.equal(resolved.catalog.cache?.reason,'RATE_LIMIT_COOLDOWN_IDENTITY_CACHE');
  assert.equal(prefetch.matchLiveEvent(fixture,resolved.catalog.events).matched,true);

  const stored=JSON.parse(await kv.get(prefetch.LIVE_CATALOG_CACHE_KEY));
  assert.equal(stored.fetchedAt,previousFetchedAt);
  assert.deepEqual(stored.events,[matchingEvent]);
});

test('refreshes the dedicated LIVE catalog when the freshly fetched catalog matches a current fixture',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  await kv.put(prefetch.LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:new Date(nowMs-120_000).toISOString(),events:[unrelatedEvent]}));

  const resolved=await prefetch.resolveLiveCatalogForMatching(
    env,
    [fixture],
    {events:[matchingEvent],cooldown:null,suppressed:false,attempts:[]},
    nowMs
  );

  assert.equal(resolved.fetchedCatalogRelevant,true);
  assert.equal(resolved.dedicatedCatalogCache,null);
  assert.equal(resolved.catalog.events[0].id,matchingEvent.id);

  const stored=JSON.parse(await kv.get(prefetch.LIVE_CATALOG_CACHE_KEY));
  assert.equal(stored.fetchedAt,new Date(nowMs).toISOString());
  assert.deepEqual(stored.events,[matchingEvent]);
});

test('does not substitute an unrelated dedicated cache when neither catalog can match the current fixture',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const cachedUnrelated={id:'cached-other',homeTeam:'Valencia',awayTeam:'Villarreal'};
  await kv.put(prefetch.LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:new Date(nowMs-60_000).toISOString(),events:[cachedUnrelated]}));

  const resolved=await prefetch.resolveLiveCatalogForMatching(
    env,
    [fixture],
    {events:[unrelatedEvent],cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'},suppressed:false,attempts:[]},
    nowMs
  );

  assert.equal(resolved.fetchedCatalogRelevant,false);
  assert.equal(resolved.dedicatedCatalogCache,null);
  assert.equal(resolved.catalog.events[0].id,unrelatedEvent.id);
  assert.equal(prefetch.matchLiveEvent(fixture,resolved.catalog.events).matched,false);
});

test('full LIVE prefetch uses relevant identity and payload caches after an unrelated partial catalog hits cooldown',async()=>{
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  const previousFetchedAt=new Date(nowMs-60_000).toISOString();
  const cachedPayload={updatedAt:new Date(nowMs-30_000).toISOString(),bookmakers:{Bet365:[]}};
  await kv.put(prefetch.LIVE_CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:previousFetchedAt,events:[matchingEvent]}));
  await prefetch.writeCachedPayload(env,matchingEvent.id,cachedPayload,nowMs-30_000);

  const originalFetchLiveCatalog=liveAdapter.fetchLiveCatalog;
  liveAdapter.fetchLiveCatalog=async()=>({
    events:[unrelatedEvent],
    cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'},
    suppressed:false,
    attempts:[{mode:'events_live',ok:true,count:1},{mode:'participant_search',ok:false,reason:'odds_api_io_http_429'}]
  });

  let networkCalls=0;
  try{
    const result=await prefetch.fetchBet365LivePayloads(env,[fixture],async()=>{
      networkCalls+=1;
      throw new Error('network_should_not_be_needed_with_fresh_payload_cache');
    },nowMs,{maxOddsQueries:1});

    assert.equal(networkCalls,0);
    assert.equal(result.diagnostics.catalogCache?.used,true);
    assert.equal(result.diagnostics.catalogCache?.source,'dedicated_live_catalog');
    assert.equal(result.diagnostics.dedicatedCatalogCache?.used,true);
    assert.equal(result.diagnostics.payloadCache.hits,1);
    assert.equal(result.diagnostics.oddsQueryCount,0);
    assert.equal(result.diagnostics.matches[0].matched,true);
    assert.equal(result.diagnostics.matches[0].bet365Payload,true);
    assert.equal(result.diagnostics.matches[0].cacheUsed,true);
    assert.deepEqual(result.payloads['101'],cachedPayload);

    const stored=JSON.parse(await kv.get(prefetch.LIVE_CATALOG_CACHE_KEY));
    assert.equal(stored.fetchedAt,previousFetchedAt);
    assert.deepEqual(stored.events,[matchingEvent]);
  }finally{
    liveAdapter.fetchLiveCatalog=originalFetchLiveCatalog;
  }
});
