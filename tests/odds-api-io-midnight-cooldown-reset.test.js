const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('expired daily odds-api.io cooldown releases LIVE provider access after UTC midnight',async()=>{
  const now=Date.parse('2026-08-20T00:07:00.000Z');
  const kv=new MemoryKV();
  await kv.put(adapter.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({
    until:'2026-08-20T00:00:00.000Z',
    reason:'ODDS_API_IO_RATE_LIMITED',
    source:'daily-quota-midnight-utc',
    dailyQuotaExhausted:true
  }));

  const calls=[];
  const result=await adapter.fetchLiveCatalog(
    {BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv},
    async url=>{
      calls.push(url);
      return new Response(JSON.stringify([
        {id:'after-reset',home:'Alpha',away:'Beta',status:'live',startsAt:'2026-08-20T00:00:00.000Z'}
      ]),{status:200});
    },
    now,
    [{fixtureId:781,homeTeam:'Alpha',awayTeam:'Beta'}]
  );

  // 2026-08-30 (commit 14b9c696, "P0 LIVE: query Bet365-filtered catalog first"): the dedicated
  // /events/live endpoint attempt was replaced by a single Bet365-filtered /v3/events query.
  assert.equal(calls.length,1);
  assert.equal(new URL(calls[0]).pathname,'/v3/events');
  assert.equal(new URL(calls[0]).searchParams.get('bookmaker'),'Bet365');
  assert.equal(result.suppressed,false);
  assert.equal(result.cooldown,null);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'after-reset');
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].ok,true);
});

test('active daily odds-api.io cooldown still suppresses LIVE provider access before UTC midnight',async()=>{
  const now=Date.parse('2026-08-19T23:59:00.000Z');
  const kv=new MemoryKV();
  await kv.put(adapter.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({
    until:'2026-08-20T00:00:00.000Z',
    reason:'ODDS_API_IO_RATE_LIMITED',
    source:'daily-quota-midnight-utc',
    dailyQuotaExhausted:true
  }));

  let calls=0;
  const result=await adapter.fetchLiveCatalog(
    {BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv},
    async()=>{calls+=1;throw new Error('provider_must_not_be_called_during_active_daily_cooldown');},
    now,
    [{fixtureId:782,homeTeam:'Alpha',awayTeam:'Beta'}]
  );

  assert.equal(calls,0);
  assert.equal(result.suppressed,true);
  assert.equal(result.cooldown.reason,'ODDS_API_IO_RATE_LIMITED');
  assert.equal(result.cooldown.until,'2026-08-20T00:00:00.000Z');
  assert.equal(result.attempts.length,0);
});
