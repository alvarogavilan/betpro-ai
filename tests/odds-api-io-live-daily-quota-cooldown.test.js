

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
