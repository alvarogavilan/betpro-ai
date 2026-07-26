const test=require('node:test');
const assert=require('node:assert/strict');

const live=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

const COOLDOWN_KEY='provider:odds-api-io:verify-cooldown:v1';
const CATALOG_KEY='provider:odds-api-io:bet365-catalog:v1';

test('active provider cooldown suppresses /odds even when cached catalog matches a live fixture',async()=>{
  const nowMs=Date.parse('2026-07-26T22:00:00.000Z');
  const values=new Map([
    [COOLDOWN_KEY,JSON.stringify({until:'2026-07-26T22:15:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED',source:'retry-after'})],
    [CATALOG_KEY,JSON.stringify({
      fetchedAt:'2026-07-26T21:50:00.000Z',
      events:[{id:'odds-event-1',status:'live',startsAt:'2026-07-26T21:30:00.000Z',home:'Home FC',away:'Away FC'}]
    })]
  ]);
  let requests=0;
  const env={
    BETPRO_ODDS_API_IO_KEY:'test-key',
    LIVE_KV:{get:async key=>values.get(key)||null,put:async()=>{}}
  };
  const result=await live.fetchBet365LivePayloads(env,[{
    fixtureId:'fixture-1',homeTeam:'Home FC',awayTeam:'Away FC',minute:35,status:'1H'
  }],async()=>{requests+=1;throw new Error('network request must be suppressed during active cooldown');},nowMs);

  assert.equal(requests,0);
  assert.deepEqual(result.payloads,{});
  assert.equal(result.diagnostics.suppressedByCooldown,true);
  assert.equal(result.diagnostics.cooldown?.reason,'ODDS_API_IO_RATE_LIMITED');
  assert.deepEqual(result.diagnostics.matches,[]);
});
