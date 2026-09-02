import test from 'node:test';
import assert from 'node:assert/strict';
import prefetch from '../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js';
import liveAdapter from '../../src/ingestion/odds-api-io-bet365-live-adapter.js';

const NOW = Date.parse('2026-08-18T00:30:00.000Z');

function memoryKv(seed={}){
  const values=new Map(Object.entries(seed));
  return {
    values,
    get:async key=>values.get(key)??null,
    put:async(key,value)=>{values.set(key,value);}
  };
}

function payload(marker){
  return {marker,bookmakers:{Bet365:[{name:'Total Goals',updatedAt:'2026-08-18T00:28:00.000Z',odds:[{line:2.5,over:'1.90',under:'1.95'}]}]}};
}

async function withCatalog(result,fn){
  const original=liveAdapter.fetchLiveCatalog;
  liveAdapter.fetchLiveCatalog=async()=>result;
  try{return await fn();}finally{liveAdapter.fetchLiveCatalog=original;}
}

test('fresh dedicated LIVE catalog cache restores identity matching during provider cooldown without odds calls', async()=>{
  const event={id:'event-cache-1',home:'Alpha',away:'Beta',date:'2026-08-18T00:00:00.000Z',status:'live'};
  const cachedPayload=payload('cached-live');
  const kv=memoryKv({
    [prefetch.LIVE_CATALOG_CACHE_KEY]:JSON.stringify({fetchedAt:new Date(NOW-10*60*1000).toISOString(),events:[event]}),
    [prefetch.payloadCacheKey(event.id)]:JSON.stringify({eventId:event.id,fetchedAt:new Date(NOW-2*60*1000).toISOString(),payload:cachedPayload})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const fixtures=[{fixtureId:'fixture-cache-1',homeTeam:'Alpha',awayTeam:'Beta'}];
  const catalog={events:[],attempts:[],suppressed:true,cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'}};
  let providerCalls=0;
  const fetchImpl=async()=>{providerCalls+=1;throw new Error('provider must not be called during cooldown cache reuse');};
  // The dedicated-cache-first path never calls fetchLiveCatalog when the identity
  // cache is fresh, so it detects cooldown via a real persisted cooldown record
  // (liveAdapter.readCooldown), not via the fetchLiveCatalog mock below.
  await liveAdapter.writeCooldown(env,NOW,{});

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:1}));

  assert.equal(providerCalls,0);
  assert.equal(result.diagnostics.catalogEvents,1);
  assert.equal(result.diagnostics.catalogCache?.source,'dedicated_live_catalog');
  assert.equal(result.diagnostics.dedicatedCatalogCache?.used,true);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(result.diagnostics.matches[0].quoteMode,'fresh_cache_during_cooldown');
  assert.equal(result.payloads['fixture-cache-1'].marker,'cached-live');
});

test('expired dedicated LIVE catalog cache fails closed during provider cooldown', async()=>{
  const event={id:'event-cache-2',home:'Gamma',away:'Delta',date:'2026-08-18T00:00:00.000Z',status:'live'};
  const kv=memoryKv({
    [prefetch.LIVE_CATALOG_CACHE_KEY]:JSON.stringify({fetchedAt:new Date(NOW-prefetch.LIVE_CATALOG_CACHE_MAX_AGE_MS-1).toISOString(),events:[event]}),
    [prefetch.payloadCacheKey(event.id)]:JSON.stringify({eventId:event.id,fetchedAt:new Date(NOW-2*60*1000).toISOString(),payload:payload('must-not-be-used')})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const fixtures=[{fixtureId:'fixture-cache-2',homeTeam:'Gamma',awayTeam:'Delta'}];
  const catalog={events:[],attempts:[],suppressed:true,cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'}};
  let providerCalls=0;
  const fetchImpl=async()=>{providerCalls+=1;throw new Error('provider must not be called during cooldown');};

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:1}));

  assert.equal(providerCalls,0);
  assert.equal(result.diagnostics.catalogEvents,0);
  assert.equal(result.diagnostics.dedicatedCatalogCache?.used,false);
  assert.equal(result.diagnostics.matches[0].matched,false);
  assert.equal(result.payloads['fixture-cache-2'],undefined);
});
