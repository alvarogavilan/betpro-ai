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
