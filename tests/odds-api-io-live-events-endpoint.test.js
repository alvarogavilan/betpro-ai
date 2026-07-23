const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');
const prematch=require('../src/ingestion/odds-api-io-bet365-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('uses the documented dedicated live events endpoint first',async()=>{
  const calls=[];
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test'},async url=>{
    calls.push(new URL(url));
    return new Response(JSON.stringify([{id:'live-1',home:'Alpha',away:'Beta',date:'2026-07-23T14:00:00.000Z'}]),{status:200});
  },Date.parse('2026-07-23T14:10:00.000Z'));
  assert.equal(calls.length,1);
  assert.equal(calls[0].pathname,'/v3/events/live');
  assert.equal(calls[0].searchParams.get('sport'),'football');
  assert.equal(result.events.length,1);
  assert.equal(result.attempts[0].mode,'dedicated_live');
});

test('falls back only to documented status live when the dedicated route is empty',async()=>{
  const calls=[];
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test'},async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/v3/events/live')return new Response(JSON.stringify([]),{status:200});
    return new Response(JSON.stringify([{id:'live-2',home:'Gamma',away:'Delta',date:'2026-07-23T14:00:00.000Z'}]),{status:200});
  },Date.parse('2026-07-23T14:10:00.000Z'));
  assert.equal(calls.length,2);
  assert.equal(calls[1].pathname,'/v3/events');
  assert.equal(calls[1].searchParams.get('status'),'live');
  assert.equal(calls.some(url=>url.searchParams.get('status')==='inplay'),false);
  assert.equal(result.events[0].id,'live-2');
  assert.deepEqual(result.attempts.map(item=>item.mode),['dedicated_live','status_live_fallback']);
});

test('uses a fresh plausible shared catalog during an active provider cooldown',async()=>{
  const now=Date.parse('2026-07-23T14:10:00.000Z');
  const kv=new MemoryKV();
  await kv.put(adapter.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({until:'2026-07-23T14:20:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED'}));
  await kv.put(prematch.CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:'2026-07-23T14:05:00.000Z',events:[{id:'cached-live',startsAt:'2026-07-23T13:45:00.000Z',homeTeam:'Alpha',awayTeam:'Beta'}]}));
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},async()=>{throw new Error('provider_must_not_be_called');},now);
  assert.equal(result.suppressed,true);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'cached-live');
  assert.equal(result.cache.used,true);
  assert.equal(result.cache.usableAfterCooldown,true);
  assert.equal(result.attempts.length,0);
});
