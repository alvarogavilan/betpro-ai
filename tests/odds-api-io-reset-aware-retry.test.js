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

test('nearby Retry-After permits exactly one same-cycle retry',async()=>{
  let calls=0;
  const fetchImpl=async()=>++calls===1
    ? response(429,{error:'rate'},{'retry-after':'0'})
    : response(200,[]);
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k'},fetchImpl,Date.now(),[{id:'e1',odds:[]}]);
  assert.equal(calls,2);
  assert.equal(out.discovery.rateLimited,false);
  assert.deepEqual(out.discovery.rateLimitRetry,{attempted:true,delayMs:250,maxWaitMs:65000,firstAttemptRateLimited:true,recovered:false,stillRateLimited:false});
});

test('reset outside bounded wait does not make a second odds-api.io request',async()=>{
  let calls=0;
  const far=new Date(Date.now()+130000).toISOString();
  const fetchImpl=async()=>{calls++;return response(429,{error:'rate'},{'x-ratelimit-reset':far});};
  const out=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'k'},fetchImpl,Date.now(),[{id:'e1',odds:[]}]);
  assert.equal(calls,1);
  assert.equal(out.discovery.rateLimited,true);
  assert.equal(out.discovery.rateLimitRetry.attempted,false);
  assert.equal(out.discovery.rateLimitRetry.reason,'RESET_OUTSIDE_BOUNDED_WAIT');
});

test('second 429 still falls through after only one retry',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;return response(429,{error:'rate'},{'retry-after':'0'});};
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
