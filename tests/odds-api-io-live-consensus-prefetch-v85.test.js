const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function market(bookmaker){return{name:'TOTAL GOALS',period:'LIVE',updatedAt:'2026-07-25T21:30:00.000Z',odds:[{selection:'over',line:2.5,decimalOdd:bookmaker==='Bet365'?1.92:1.94}]};}
function payload(bookmakers=['Bet365','Winamax FR','SingBet']){return{updatedAt:'2026-07-25T21:30:00.000Z',bookmakers:Object.fromEntries(bookmakers.map(name=>[name,[market(name)]]))};}
function response(body,{ok=true,status=200,headers={}}={}){return{ok,status,headers:{get:name=>headers[String(name).toLowerCase()]??null},json:async()=>body};}

test('requests the governed bookmaker basket with Bet365 mandatory',()=>{
  assert.deepEqual(prefetch.liveQuoteBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Winamax FR,SingBet'}),['Bet365','Winamax FR','SingBet']);
});

test('fetches one reusable multi-bookmaker payload',async()=>{
  const calls=[];
  const result=await prefetch.fetchReusableOddsPayload({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,SingBet'},'event-1',async url=>{calls.push(url);return response(payload());});
  assert.equal(calls.length,1);
  const url=new URL(calls[0]);
  assert.equal(url.pathname,'/v3/odds');
  assert.equal(url.searchParams.get('eventId'),'event-1');
  assert.equal(url.searchParams.get('bookmakers'),'Bet365,Winamax FR,SingBet');
  assert.equal(result.mode,'governed_consensus');
  assert.equal(result.payload.__betproConsensusPrefetch.complete,true);
  assert.deepEqual(result.returnedBookmakers,['Bet365','Winamax FR','SingBet']);
});

test('falls back to Bet365-only only for capability errors',async()=>{
  const calls=[];
  const result=await prefetch.fetchReusableOddsPayload({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,SingBet'},'event-2',async url=>{calls.push(url);if(calls.length===1)return response({error:'bookmaker capability'},{ok:false,status:403});return response(payload(['Bet365']));});
  assert.equal(calls.length,2);
  assert.equal(new URL(calls[1]).searchParams.get('bookmakers'),'Bet365');
  assert.equal(result.mode,'bet365_capability_fallback');
  assert.equal(result.payload.__betproConsensusPrefetch.complete,false);
});

test('does not spend a Bet365 fallback request after rate limiting',async()=>{
  let calls=0;
  await assert.rejects(()=>prefetch.fetchReusableOddsPayload({BETPRO_ODDS_API_IO_KEY:'test'},'event-3',async()=>{calls+=1;return response({error:'rate limited'},{ok:false,status:429});}),/odds_api_io_http_429/);
  assert.equal(calls,1);
});

test('stops provider odds calls on the first 429 but continues cache-only diagnostics for later matches',async()=>{
  const nowMs=Date.parse('2026-07-25T21:30:00.000Z');
  const kv=new MemoryKV();
  const calls=[];
  const catalog=[{id:'event-a',startsAt:'2026-07-25T21:00:00.000Z',homeTeam:'Alpha',awayTeam:'Beta'},{id:'event-b',startsAt:'2026-07-25T21:05:00.000Z',homeTeam:'Gamma',awayTeam:'Delta'}];
  const result=await prefetch.fetchBet365LivePayloads(
    {BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv,BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000'},
    [
      {fixtureId:1,startsAt:'2026-07-25T21:00:00.000Z',homeTeam:'Alpha',awayTeam:'Beta'},
      {fixtureId:2,startsAt:'2026-07-25T21:05:00.000Z',homeTeam:'Gamma',awayTeam:'Delta'}
    ],
    async url=>{
      calls.push(url);
      const parsed=new URL(url);
      if(parsed.pathname==='/v3/events')return response(catalog);
      if(parsed.pathname==='/v3/odds')return response({error:'Rate limit exceeded'},{ok:false,status:429,headers:{'retry-after':'60','x-ratelimit-remaining':'0'}});
      throw new Error(`unexpected_${parsed.pathname}`);
    },
    nowMs
  );
  assert.equal(calls.filter(url=>new URL(url).pathname==='/v3/odds').length,1);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(result.diagnostics.matches.length,2);
  assert.equal(result.diagnostics.matches[0].fixtureId,1);
  assert.equal(result.diagnostics.matches[0].reason,'odds_api_io_http_429');
  assert.equal(result.diagnostics.matches[1].fixtureId,2);
  assert.equal(result.diagnostics.matches[1].reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT');
  assert.equal(result.diagnostics.cooldown.reason,'ODDS_API_IO_RATE_LIMITED');
  assert.equal(result.diagnostics.cooldown.source,'retry-after');
  assert.ok(await kv.get(prefetch.RATE_LIMIT_COOLDOWN_KEY));
  assert.deepEqual(result.payloads,{});
});

test('exposes the normalized catalog event identities used for matching, not just a count',async()=>{
  const nowMs=Date.parse('2026-07-25T21:30:00.000Z');
  const kv=new MemoryKV();
  const result=await prefetch.fetchBet365LivePayloads(
    {BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},
    [{fixtureId:9,homeTeam:'Independiente del Valle',awayTeam:'Emelec'}],
    async url=>{
      if(url.includes('/events')) return response([{id:'event-a',startsAt:'2026-07-25T21:00:00.000Z',homeTeam:'Real Betis Balompié',awayTeam:'Sevilla FC'}]);
      throw new Error(`unexpected_${url}`);
    },
    nowMs
  );
  assert.equal(result.diagnostics.catalogEvents,1);
  assert.equal(result.diagnostics.catalogEventDetails.length,1);
  assert.equal(result.diagnostics.catalogEventDetails[0].eventId,'event-a');
  assert.equal(result.diagnostics.catalogEventDetails[0].home,'real betis balompie');
  assert.equal(result.diagnostics.catalogEventDetails[0].away,'sevilla');
  assert.equal(result.diagnostics.matches[0].matched,false);
});

// 2026-08-30 (commit 4692a47d, "P0 LIVE: batch Odds-API.io payload recovery with multi-odds"):
// odds recovery now issues one /odds/multi request per up to MULTI_ODDS_MAX_EVENTS(10) matched
// fixtures instead of one /odds request per fixture, so oddsQueryLimit bounds provider REQUESTS,
// not events. 11 matched fixtures forces a 2nd batch; a budget of 1 request proves the budget is
// still enforced across batches, not just individual events (confirmed current by the still-
// passing tests/ingestion/odds-api-io-live-multi-odds.test.js).
test('spends the LIVE odds budget only after fresh catalog matching',async()=>{
  const nowMs=Date.parse('2026-08-17T06:30:00.000Z');
  const kv=new MemoryKV();
  const calls=[];
  const missingFixtures=[
    {fixtureId:1,homeTeam:'Missing One',awayTeam:'Missing Two'},
    {fixtureId:2,homeTeam:'Also Missing',awayTeam:'Still Missing'}
  ];
  const matchedFixtures=Array.from({length:11},(_,index)=>({fixtureId:100+index,homeTeam:`Home Team ${index}`,awayTeam:`Away Team ${index}`}));
  const fixtures=[...missingFixtures,...matchedFixtures];
  const catalog=matchedFixtures.map((fixture,index)=>({id:`event-${index}`,homeTeam:fixture.homeTeam,awayTeam:fixture.awayTeam}));
  const result=await prefetch.fetchBet365LivePayloads(
    {BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},
    fixtures,
    async url=>{
      calls.push(url);
      const parsed=new URL(url);
      if(parsed.pathname==='/v3/events')return response(catalog);
      if(parsed.pathname==='/v3/odds/multi')return response(parsed.searchParams.get('eventIds').split(',').map(id=>({...payload(),id})));
      throw new Error(`unexpected_${parsed.pathname}`);
    },
    nowMs,
    {maxOddsQueries:1}
  );
  const oddsCalls=calls.filter(url=>new URL(url).pathname==='/v3/odds/multi');
  const firstBatch=matchedFixtures.slice(0,10),excluded=matchedFixtures[10];
  assert.equal(oddsCalls.length,1);
  assert.equal(new URL(oddsCalls[0]).searchParams.get('eventIds'),firstBatch.map((_,index)=>`event-${index}`).join(','));
  assert.equal(result.diagnostics.oddsQueryLimit,1);
  assert.equal(result.diagnostics.oddsQueryCount,1);
  assert.equal(result.diagnostics.oddsBatchRequests,1);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,firstBatch.map(fixture=>fixture.fixtureId));
  assert.deepEqual(Object.keys(result.payloads).map(Number).sort((a,b)=>a-b),firstBatch.map(fixture=>fixture.fixtureId).sort((a,b)=>a-b));
  assert.equal(result.diagnostics.matches.find(item=>item.fixtureId===excluded.fixtureId).reason,'BET365_ODDS_QUERY_BUDGET_EXCLUDED');
});

test('reuses every fresh cached matched payload during cooldown without spending the paid odds budget',async()=>{
  const nowMs=Date.parse('2026-08-17T07:00:00.000Z');
  const kv=new MemoryKV();
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  const fixtures=[
    {fixtureId:3,homeTeam:'Deportes Iquique',awayTeam:'Antofagasta'},
    {fixtureId:4,homeTeam:'Union Omaha',awayTeam:'Richmond Kickers'},
    {fixtureId:5,homeTeam:'Huntsville City',awayTeam:'Inter Miami II'}
  ];
  const catalog=[
    {id:'event-3',homeTeam:'Deportes Iquique',awayTeam:'Antofagasta'},
    {id:'event-4',homeTeam:'Union Omaha',awayTeam:'Richmond Kickers'},
    {id:'event-5',homeTeam:'Huntsville City',awayTeam:'Inter Miami II'}
  ];

  await kv.put(prefetch.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({
    until:'2026-08-17T07:10:00.000Z',
    reason:'ODDS_API_IO_RATE_LIMITED',
    source:'retry-after'
  }));
  await prefetch.writeLiveCatalogCache(env,catalog,nowMs-60_000);
  for(const event of catalog) await prefetch.writeCachedPayload(env,event.id,payload(),nowMs-60_000);

  let networkCalls=0;
  const result=await prefetch.fetchBet365LivePayloads(env,fixtures,async()=>{
    networkCalls+=1;
    throw new Error('network_should_be_suppressed_during_cooldown');
  },nowMs,{maxOddsQueries:2});

  assert.equal(networkCalls,0);
  assert.equal(result.diagnostics.suppressedByCooldown,true);
  assert.equal(result.diagnostics.oddsQueryLimit,2);
  assert.equal(result.diagnostics.oddsQueryCount,0);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,[]);
  assert.equal(result.diagnostics.payloadCache.hits,3);
  assert.deepEqual(Object.keys(result.payloads),['3','4','5']);
});