const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');
const prematch=require('../src/ingestion/odds-api-io-bet365-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// The Bet365-filtered /v3/events query remains the primary attempt. The dedicated /v3/events/live
// route is only a bounded fallback after a primary miss; production's verified LIVE scan does not
// call this helper at all when there are no Bet365 query targets.
test('uses the Bet365-filtered live events query as the sole primary attempt when it already returns coverage',async()=>{
  const calls=[];
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test'},async url=>{
    calls.push(new URL(url));
    return new Response(JSON.stringify([{id:'live-1',home:'Alpha',away:'Beta',date:'2026-07-23T14:00:00.000Z',status:'live'}]),{status:200});
  },Date.parse('2026-07-23T14:10:00.000Z'));
  assert.equal(calls.length,1);
  assert.equal(calls[0].pathname,'/v3/events');
  assert.equal(calls[0].searchParams.get('sport'),'football');
  assert.equal(calls[0].searchParams.get('status'),'live');
  assert.equal(calls[0].searchParams.get('bookmaker'),'Bet365');
  assert.equal(result.events.length,1);
  assert.equal(result.attempts[0].mode,'status_live_bet365_primary');
});

test('direct helper may use one dedicated fallback after an empty primary catalog',async()=>{
  const calls=[];
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test'},async url=>{
    calls.push(new URL(url));
    return new Response(JSON.stringify([]),{status:200});
  },Date.parse('2026-07-23T14:10:00.000Z'),[]);
  assert.equal(calls.length,2);
  assert.equal(calls[0].pathname,'/v3/events');
  assert.equal(calls[1].pathname,'/v3/events/live');
  assert.equal(result.events.length,0);
  assert.deepEqual(result.attempts.map(item=>item.mode),['status_live_bet365_primary','dedicated_live_events_fallback']);
});

test('recovers an exact live fixture through participant lookup when both catalog routes miss it',async()=>{
  const calls=[];
  const fixture={fixtureId:77,homeTeam:'Real Betis Balompie',awayTeam:'Sevilla'};
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_LIVE_BET365_QUERY_LIMIT:'8'},async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/v3/events/live')return new Response(JSON.stringify([]),{status:200});
    if(parsed.pathname==='/v3/participants')return new Response(JSON.stringify([{id:55,name:'Real Betis Balompie',sport:'football'}]),{status:200});
    if(parsed.pathname==='/v3/events'&&parsed.searchParams.has('participantId'))return new Response(JSON.stringify([
      {id:'pending',home:'Real Betis Balompie',away:'Sevilla',date:'2026-07-23T14:00:00.000Z',status:'pending'},
      {id:'live-participant',home:'Real Betis Balompie',away:'Sevilla',date:'2026-07-23T14:00:00.000Z',status:'live'}
    ]),{status:200});
    if(parsed.pathname==='/v3/events')return new Response(JSON.stringify([]),{status:200});
    throw new Error(`unexpected_${url}`);
  },Date.parse('2026-07-23T14:10:00.000Z'),[fixture]);
  assert.equal(calls.length,4);
  assert.equal(calls[0].pathname,'/v3/events');
  assert.equal(calls[1].pathname,'/v3/events/live');
  assert.equal(calls[2].pathname,'/v3/participants');
  assert.equal(calls[2].searchParams.get('search'),'Real Betis Balompie');
  assert.equal(calls[3].pathname,'/v3/events');
  assert.equal(calls[3].searchParams.get('participantId'),'55');
  assert.equal(calls[3].searchParams.get('status'),'live');
  assert.equal(calls[3].searchParams.get('bookmaker'),'Bet365');
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'live-participant');
  assert.equal(result.attempts.at(-2).mode,'participant_search');
  assert.equal(result.attempts.at(-1).mode,'participant_live_events');
  assert.equal(result.attempts.at(-1).matched,true);
});

test('participant recovery rejects ambiguous participants, non-live events and reversed fixtures',async()=>{
  const now=Date.parse('2026-07-23T14:10:00.000Z');
  const fixtures=[{fixtureId:1,homeTeam:'Alpha United',awayTeam:'Beta City'}];
  const ambiguous=adapter.uniqueParticipantMatch('Alpha United',[{id:1,name:'Alpha United'},{id:2,name:'Alpha United FC'}]);
  assert.equal(ambiguous.matched,false);
  assert.equal(ambiguous.reason,'BET365_LIVE_PARTICIPANT_AMBIGUOUS');
  const result=await adapter.recoverLiveCatalogByParticipant({BETPRO_ODDS_API_IO_KEY:'test'},fixtures,async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/participants')return new Response(JSON.stringify([{id:1,name:'Alpha United'}]),{status:200});
    return new Response(JSON.stringify([
      {id:'pending',home:'Alpha United',away:'Beta City',date:'2026-07-23T14:00:00.000Z',status:'pending'},
      {id:'reversed',home:'Beta City',away:'Alpha United',date:'2026-07-23T14:00:00.000Z',status:'live'}
    ]),{status:200});
  },now);
  assert.equal(result.events.length,0);
  assert.equal(result.attempts.at(-1).matched,false);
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
