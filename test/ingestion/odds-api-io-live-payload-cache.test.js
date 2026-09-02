import test from 'node:test';
import assert from 'node:assert/strict';
import prefetch from '../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js';
import liveAdapter from '../../src/ingestion/odds-api-io-bet365-live-adapter.js';

const NOW = Date.parse('2026-08-17T15:00:00.000Z');

function response(body, status=200){
  return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>body};
}

// /odds/multi returns an array of payloads keyed by `id`; this mirrors that
// contract for a chunk of eventIds mapped 1:1 to a payload fixture.
function multiResponse(entries, status=200){
  return response(entries.map(([id,body])=>({id,...body})),status);
}

function memoryKv(seed={}){
  const values=new Map(Object.entries(seed));
  return {
    values,
    get:async key=>values.get(key)??null,
    put:async(key,value)=>{values.set(key,value);}
  };
}

function payload(marker){
  return {marker,bookmakers:{Bet365:[{name:'Total Goals',updatedAt:'2026-08-17T14:58:00.000Z',odds:[{line:2.5,over:'1.90',under:'1.95'}]}]}};
}

async function withCatalog(result,fn){
  const original=liveAdapter.fetchLiveCatalog;
  liveAdapter.fetchLiveCatalog=async()=>result;
  try{return await fn();}finally{liveAdapter.fetchLiveCatalog=original;}
}

test('normal LIVE operation reuses fresh matched payload before spending the bounded odds query', async()=>{
  const cachedPayload=payload('cached');
  const fetchedPayload=payload('fetched');
  const kv=memoryKv({
    [prefetch.payloadCacheKey('event-1')]:JSON.stringify({eventId:'event-1',fetchedAt:new Date(NOW-5*60*1000).toISOString(),payload:cachedPayload})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const fixtures=[
    {fixtureId:'fixture-1',homeTeam:'Alpha',awayTeam:'Beta'},
    {fixtureId:'fixture-2',homeTeam:'Gamma',awayTeam:'Delta'}
  ];
  const catalog={events:[
    {id:'event-1',home:'Alpha',away:'Beta',date:'2026-08-17T14:30:00.000Z',status:'live'},
    {id:'event-2',home:'Gamma',away:'Delta',date:'2026-08-17T14:30:00.000Z',status:'live'}
  ],attempts:[],suppressed:false,cooldown:null};
  const urls=[];
  const fetchImpl=async url=>{urls.push(url);return multiResponse([['event-2',fetchedPayload]]);};

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:1}));

  assert.equal(result.payloads['fixture-1'].marker,'cached');
  assert.equal(result.payloads['fixture-2'].marker,'fetched');
  assert.equal(urls.filter(url=>url.includes('/odds/multi?')).length,1);
  assert.match(urls[0],/eventIds=event-2/);
  assert.equal(result.diagnostics.oddsQueryCount,1);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,['fixture-2']);
  assert.deepEqual(result.diagnostics.payloadCache,{attempted:true,hits:1,misses:1});
  const cachedMatch=result.diagnostics.matches.find(item=>item.fixtureId==='fixture-1');
  assert.equal(cachedMatch.quoteMode,'fresh_cache');
  assert.equal(cachedMatch.cacheUsed,true);
  assert.equal(cachedMatch.cacheAgeMs,5*60*1000);
});

test('stale payload cache is rejected and consumes the existing bounded odds query', async()=>{
  const stalePayload=payload('stale');
  const freshPayload=payload('fresh-from-provider');
  const kv=memoryKv({
    [prefetch.payloadCacheKey('event-3')]:JSON.stringify({eventId:'event-3',fetchedAt:new Date(NOW-16*60*1000).toISOString(),payload:stalePayload})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const fixtures=[{fixtureId:'fixture-3',homeTeam:'Epsilon',awayTeam:'Zeta'}];
  const catalog={events:[{id:'event-3',home:'Epsilon',away:'Zeta',date:'2026-08-17T14:30:00.000Z',status:'live'}],attempts:[],suppressed:false,cooldown:null};
  let oddsCalls=0;
  const fetchImpl=async()=>{oddsCalls+=1;return multiResponse([['event-3',freshPayload]]);};

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:1}));

  assert.equal(oddsCalls,1);
  assert.equal(result.payloads['fixture-3'].marker,'fresh-from-provider');
  assert.equal(result.diagnostics.oddsQueryCount,1);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,['fixture-3']);
  assert.deepEqual(result.diagnostics.payloadCache,{attempted:true,hits:0,misses:1});
  assert.equal(result.diagnostics.matches[0].cacheUsed,false);
});

test('cooldown path still reuses only fresh cached payloads without provider odds calls', async()=>{
  const cachedPayload=payload('cooldown-cache');
  const kv=memoryKv({
    [prefetch.payloadCacheKey('event-4')]:JSON.stringify({eventId:'event-4',fetchedAt:new Date(NOW-2*60*1000).toISOString(),payload:cachedPayload})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const fixtures=[{fixtureId:'fixture-4',homeTeam:'Eta',awayTeam:'Theta'}];
  const catalog={events:[{id:'event-4',home:'Eta',away:'Theta',date:'2026-08-17T14:30:00.000Z',status:'live'}],attempts:[],suppressed:true,cooldown:{reason:'ODDS_API_IO_RATE_LIMITED'}};
  let providerCalls=0;
  const fetchImpl=async()=>{providerCalls+=1;throw new Error('provider must not be called during cooldown cache reuse');};

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:1}));

  assert.equal(providerCalls,0);
  assert.equal(result.payloads['fixture-4'].marker,'cooldown-cache');
  assert.equal(result.diagnostics.oddsQueryCount,0);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,[]);
  assert.deepEqual(result.diagnostics.payloadCache,{attempted:true,hits:1,misses:0});
  assert.equal(result.diagnostics.matches[0].quoteMode,'fresh_cache_during_cooldown');
});

test('after the first batch 429 LIVE stops further provider calls and still serves an already-cached fixture', async()=>{
  // Uncached fixtures fill the first MULTI_ODDS_MAX_EVENTS(=10)-sized batch chunk
  // (fixture-p0..fixture-p9); that single /odds/multi call is the one that gets
  // rate-limited, so every fixture inside it shares the same immediate rejection
  // reason. One more uncached fixture (fixture-p10) forms a second chunk that is
  // never attempted (stoppedAfterRateLimit short-circuits it), and a separately
  // cached fixture is resolved upfront regardless of the later rate limit.
  const laterCachedPayload=payload('later-cache');
  const kv=memoryKv({
    [prefetch.payloadCacheKey('event-cached')]:JSON.stringify({eventId:'event-cached',fetchedAt:new Date(NOW-3*60*1000).toISOString(),payload:laterCachedPayload})
  });
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const chunkOneIds=Array.from({length:10},(_,index)=>`p${index}`);
  const fixtures=[
    {fixtureId:'fixture-cached',homeTeam:'Lambda',awayTeam:'Mu'},
    ...chunkOneIds.map(id=>({fixtureId:`fixture-${id}`,homeTeam:`Home-${id}`,awayTeam:`Away-${id}`})),
    {fixtureId:'fixture-p10',homeTeam:'Nu',awayTeam:'Xi'}
  ];
  const catalog={events:[
    {id:'event-cached',home:'Lambda',away:'Mu',date:'2026-08-17T14:30:00.000Z',status:'live'},
    ...chunkOneIds.map(id=>({id:`event-${id}`,home:`Home-${id}`,away:`Away-${id}`,date:'2026-08-17T14:30:00.000Z',status:'live'})),
    {id:'event-p10',home:'Nu',away:'Xi',date:'2026-08-17T14:30:00.000Z',status:'live'}
  ],attempts:[],suppressed:false,cooldown:null};
  let providerCalls=0;
  const fetchImpl=async()=>{providerCalls+=1;return response({message:'rate limited'},429);};

  const result=await withCatalog(catalog,()=>prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,NOW,{maxOddsQueries:5}));

  assert.equal(providerCalls,1);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(result.diagnostics.oddsQueryCount,1);
  assert.deepEqual(result.diagnostics.oddsQueryFixtureIds,chunkOneIds.map(id=>`fixture-${id}`));
  assert.deepEqual(result.diagnostics.payloadCache,{attempted:true,hits:1,misses:11});
  assert.equal(result.payloads['fixture-cached'].marker,'later-cache');
  const cachedMatch=result.diagnostics.matches.find(item=>item.fixtureId==='fixture-cached');
  assert.equal(cachedMatch.quoteMode,'fresh_cache');
  assert.equal(cachedMatch.cacheUsed,true);
  const rateLimitedMatch=result.diagnostics.matches.find(item=>item.fixtureId==='fixture-p0');
  assert.equal(rateLimitedMatch.reason,'odds_api_io_http_429');
  const laterMissingMatch=result.diagnostics.matches.find(item=>item.fixtureId==='fixture-p10');
  assert.equal(laterMissingMatch.reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT');
});