const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../src/ingestion/odds-api-io-bet365-resilient-adapter');

function response(status,payload,headers={}){
  return{
    ok:status>=200&&status<300,
    status,
    headers:{get(name){const key=Object.keys(headers).find(k=>k.toLowerCase()===String(name).toLowerCase());return key?headers[key]:null;}},
    async json(){return payload;}
  };
}
function memoryKv(){
  const values=new Map();
  return{
    async get(key){return values.get(key)??null;},
    async put(key,value){values.set(key,value);},
    values
  };
}

// The selected-bookmaker-roster check (/bookmakers/selected) runs before the legacy retry path
// on every real call now -- give it its own deterministic, non-429 failure so `calls` below keeps
// counting exactly what each test asserts about: the legacy price-request retry sequence.
function rosterUnavailableThenCount(){
  let calls=0;
  return{fetchImpl:async url=>{
    if(String(url).includes('/bookmakers/selected'))return response(500,{error:'roster_unavailable'});
    calls++;
    return calls===1?response(429,{error:'rate'},{'retry-after':'0'}):response(200,[]);
  },getCalls:()=>calls};
}

test('nearby Retry-After permits exactly one same-cycle retry',async()=>{
  const {fetchImpl,getCalls}=rosterUnavailableThenCount();
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k'},fetchImpl,Date.now(),[{id:'e1',odds:[]}]);
  assert.equal(getCalls(),2);
  assert.equal(out.discovery.rateLimited,false);
  assert.deepEqual(out.discovery.rateLimitRetry,{attempted:true,delayMs:250,maxWaitMs:65000,firstAttemptRateLimited:true,recovered:false,stillRateLimited:false});
});

test('reset outside bounded wait does not make a second odds-api.io request',async()=>{
  let calls=0;
  const far=new Date(Date.now()+130000).toISOString();
  const fetchImpl=async url=>{
    if(String(url).includes('/bookmakers/selected'))return response(500,{error:'roster_unavailable'});
    calls++;return response(429,{error:'rate'},{'x-ratelimit-reset':far});
  };
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k'},fetchImpl,Date.now(),[{id:'e1',odds:[]}]);
  assert.equal(calls,1);
  assert.equal(out.discovery.rateLimited,true);
  assert.equal(out.discovery.rateLimitRetry.attempted,false);
  assert.equal(out.discovery.rateLimitRetry.reason,'RESET_OUTSIDE_BOUNDED_WAIT');
});

test('second 429 still falls through after only one retry',async()=>{
  let calls=0;
  const fetchImpl=async url=>{
    if(String(url).includes('/bookmakers/selected'))return response(500,{error:'roster_unavailable'});
    calls++;return response(429,{error:'rate'},{'retry-after':'0'});
  };
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k'},fetchImpl,Date.now(),[{id:'e1',odds:[]}]);
  assert.equal(calls,2);
  assert.equal(out.discovery.rateLimited,true);
  assert.equal(out.discovery.rateLimitRetry.attempted,true);
  assert.equal(out.discovery.rateLimitRetry.stillRateLimited,true);
});

test('retry delay parser accepts ISO x-ratelimit-reset without touching freshness policy',()=>{
  const now=Date.now();
  const reset=new Date(now+5000).toISOString();
  const delay=resilient.oddsApiIoRetryDelayMs(response(429,{}, {'x-ratelimit-reset':reset}),now);
  assert.ok(delay>=5000&&delay<=5500);
  assert.equal(resilient.MAX_QUOTE_AGE_MS,15*60*1000);
});

test('far 429 persists provider reset in KV along with the real rate-limit context',async()=>{
  const now=Date.parse('2099-01-01T12:00:00Z'),kv=memoryKv(),reset=new Date(now+45*60*1000).toISOString();
  const fetchImpl=async url=>String(url).includes('odds-api')
    ? response(429,{error:'daily quota exceeded'},{'x-ratelimit-reset':reset,'x-ratelimit-limit':'5000','x-ratelimit-remaining':'0'})
    : response(200,{paging:{current:1,total:1},response:[]});
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k',LIVE_KV:kv},fetchImpl,now,[{id:'e1',odds:[]}]);
  const stored=JSON.parse(await kv.get(resilient.ODDS_API_IO_COOLDOWN_KEY));
  assert.equal(stored.resetAt,reset);
  assert.equal(stored.reason,'odds_api_io_http_429');
  assert.equal(stored.rateLimitContext.limit,'5000');
  assert.equal(stored.rateLimitContext.remaining,'0');
  assert.equal(stored.rateLimitContext.errorMessage,'daily quota exceeded');
  assert.equal(out.discovery.rateLimitRetry.reason,'RESET_OUTSIDE_BOUNDED_WAIT');
  assert.equal(out.discovery.persistentCooldown.resetAt,reset);
  assert.equal(out.discovery.persistentCooldown.rateLimitContext.remaining,'0');
});

test('a subsequent cycle reading the persisted cooldown still sees the same rate-limit context',async()=>{
  const now=Date.parse('2099-01-01T12:00:00Z'),kv=memoryKv(),reset=new Date(now+60_000).toISOString();
  await kv.put(resilient.ODDS_API_IO_COOLDOWN_KEY,JSON.stringify({resetAt:reset,observedAt:new Date(now).toISOString(),reason:'odds_api_io_http_429',rateLimitContext:{limit:'5000',remaining:'0',errorMessage:'daily quota exceeded'}}));
  const cooldown=await resilient.readOddsApiIoCooldown({LIVE_KV:kv},now+30_000);
  assert.equal(cooldown.rateLimitContext.limit,'5000');
  assert.equal(cooldown.rateLimitContext.remaining,'0');
  assert.equal(cooldown.rateLimitContext.errorMessage,'daily quota exceeded');
});

test('subsequent cycle inside persisted cooldown skips odds-api.io entirely',async()=>{
  const now=Date.parse('2099-01-01T12:00:00Z'),kv=memoryKv(),reset=new Date(now+45*60*1000).toISOString();
  await kv.put(resilient.ODDS_API_IO_COOLDOWN_KEY,JSON.stringify({resetAt:reset,observedAt:new Date(now).toISOString(),reason:'odds_api_io_http_429'}));
  let oddsApiIoCalls=0;
  const fetchImpl=async url=>{
    if(String(url).includes('odds-api')){oddsApiIoCalls++;return response(500,{error:'must not call'});}
    return response(200,{paging:{current:1,total:1},response:[]});
  };
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k',BETPRO_API_FOOTBALL_KEY:'af',LIVE_KV:kv},fetchImpl,now+60_000,[{id:'e1',odds:[]}]);
  assert.equal(oddsApiIoCalls,0);
  assert.equal(out.discovery.oddsApiIoRequestSkipped,true);
  assert.equal(out.discovery.upstreamRateLimit.source,'persistent_429_reset');
});

test('persisted cooldown expires naturally at reset time',async()=>{
  const now=Date.parse('2099-01-01T12:00:00Z'),kv=memoryKv(),reset=new Date(now+60_000).toISOString();
  await kv.put(resilient.ODDS_API_IO_COOLDOWN_KEY,JSON.stringify({resetAt:reset,observedAt:new Date(now).toISOString(),reason:'odds_api_io_http_429'}));
  assert.ok(await resilient.readOddsApiIoCooldown({LIVE_KV:kv},now+59_000));
  assert.equal(await resilient.readOddsApiIoCooldown({LIVE_KV:kv},now+60_000),null);
});
test('selected price 429 falls through to multi endpoint and gets exactly one bounded reset-aware retry',async()=>{
  const now=Date.now(),kv=memoryKv();
  let singleCalls=0,multiCalls=0;
  const fetchImpl=async url=>{
    const parsed=new URL(String(url));
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response(200,{selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.pathname.endsWith('/odds/multi')){
      multiCalls++;
      return multiCalls===1
        ? response(429,{error:'rate'},{'retry-after':'0','x-ratelimit-limit':'5000','x-ratelimit-remaining':'0'})
        : response(200,[]);
    }
    if(parsed.pathname.endsWith('/odds')){singleCalls++;return response(429,{error:'rate'});}
    throw new Error(`unexpected_request:${url}`);
  };
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k',LIVE_KV:kv},fetchImpl,now,[{id:'e1',odds:[]}]);
  assert.equal(singleCalls,1);
  assert.equal(multiCalls,2);
  assert.equal(out.discovery.rateLimited,false);
  assert.equal(out.discovery.rateLimitRetry.attempted,true);
  assert.equal(out.discovery.rateLimitRetry.stillRateLimited,false);
  assert.equal(out.discovery.recoveryTriggeredBy,'selected_price_429_reset_aware_multi');
  assert.equal(out.discovery.selectedBookmakerConsensus.rateLimited,true);
});
