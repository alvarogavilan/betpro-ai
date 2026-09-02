const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('daily odds-api.io quota keeps LIVE suppressed until next UTC midnight instead of the six-hour cap',async()=>{
  const now=Date.parse('2026-08-16T14:07:29.000Z');
  const kv=new MemoryKV();
  const hourlyReset='2026-08-16T15:07:29.000Z';
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv};
  let providerCalls=0;
  const first=await adapter.fetchLiveCatalog(env,async()=>{
    providerCalls+=1;
    return new Response(JSON.stringify({
      error:"You've hit the free plan's daily limit of 500 requests. It resets at midnight UTC."
    }),{
      status:429,
      headers:{
        'x-ratelimit-limit':'500',
        'x-ratelimit-remaining':'0',
        'x-ratelimit-reset':hourlyReset
      }
    });
  },now);

  assert.equal(providerCalls,1);
  assert.equal(first.cooldown.until,'2026-08-17T00:00:00.000Z');
  assert.equal(first.cooldown.source,'daily-quota-midnight-utc');
  assert.equal(first.cooldown.dailyQuotaExhausted,true);

  const stored=JSON.parse(await kv.get(adapter.RATE_LIMIT_COOLDOWN_KEY));
  assert.equal(stored.until,'2026-08-17T00:00:00.000Z');
  assert.equal(stored.dailyQuotaExhausted,true);

  const sevenHoursLater=now+7*60*60*1000;
  const second=await adapter.fetchLiveCatalog(env,async()=>{
    providerCalls+=1;
    throw new Error('provider_must_not_be_called_before_daily_reset');
  },sevenHoursLater);

  assert.equal(second.suppressed,true);
  assert.equal(second.cooldown.until,'2026-08-17T00:00:00.000Z');
  assert.equal(second.cooldown.dailyQuotaExhausted,true);
  assert.equal(providerCalls,1,'the old six-hour cap would have caused a second guaranteed 429 here');
});

test('ordinary short 429 still honors the provider reset and is not promoted to midnight',()=>{
  const now=Date.parse('2026-08-16T14:07:29.000Z');
  const reset='2026-08-16T14:09:29.000Z';
  const target=adapter.cooldownTarget({},now,{reset,detail:'Rate limit exceeded. Please try again later.'});
  assert.equal(new Date(target.untilMs).toISOString(),reset);
  assert.equal(target.source,'x-ratelimit-reset');
  assert.equal(target.dailyQuotaExhausted,false);
});

test('an odds-endpoint daily 429 immediately suppresses every remaining Bet365 request through midnight',async()=>{
  const now=Date.parse('2026-09-02T20:55:00.000Z');
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv};
  await kv.put('provider:odds-api-io:bet365-catalog:v1',JSON.stringify({
    fetchedAt:new Date(now).toISOString(),
    events:[
      {id:'evt-1',startsAt:'2026-09-02T20:00:00.000Z',homeTeam:'Alpha',awayTeam:'Beta'},
      {id:'evt-2',startsAt:'2026-09-02T20:00:00.000Z',homeTeam:'Gamma',awayTeam:'Delta'}
    ]
  }));
  const fixtures=[
    {fixtureId:1,homeTeam:'Alpha',awayTeam:'Beta'},
    {fixtureId:2,homeTeam:'Gamma',awayTeam:'Delta'}
  ];
  let providerCalls=0;
  const first=await adapter.fetchBet365LivePayloads(env,fixtures,async()=>{
    providerCalls+=1;
    return new Response(JSON.stringify({
      error:"You've hit the free plan's daily limit of 500 requests. It resets at midnight UTC."
    }),{status:429,headers:{'x-ratelimit-limit':'500','x-ratelimit-remaining':'0'}});
  },now);

  assert.equal(providerCalls,1,'the second matched fixture must not spend another guaranteed 429');
  assert.equal(first.diagnostics.suppressedByCooldown,true);
  assert.equal(first.diagnostics.cooldown.until,'2026-09-03T00:00:00.000Z');
  assert.equal(first.diagnostics.matches.length,2);
  assert.equal(first.diagnostics.matches[0].reason,'ODDS_API_IO_RATE_LIMITED');
  assert.equal(first.diagnostics.matches[1].reason,'ODDS_API_IO_RATE_LIMITED');

  const second=await adapter.fetchBet365LivePayloads(env,fixtures,async()=>{
    providerCalls+=1;
    throw new Error('provider_must_not_be_called_while_daily_cooldown_is_active');
  },now+60_000);
  assert.equal(providerCalls,1);
  assert.equal(second.diagnostics.suppressedByCooldown,true);
  assert.equal(second.diagnostics.cooldown.until,'2026-09-03T00:00:00.000Z');
  assert.equal(second.diagnostics.matches.every(item=>item.reason==='ODDS_API_IO_RATE_LIMITED'),true);
});
