const test=require('node:test');
const assert=require('node:assert/strict');

const liveAdapter=require('../../src/ingestion/odds-api-io-bet365-live-adapter.js');
const prefetch=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

function response(status,body,headers={}){
  return{
    ok:status>=200&&status<300,
    status,
    headers:{get(name){return headers[String(name).toLowerCase()]||null;}},
    async json(){return body;}
  };
}

test('a 429 during bounded single-event fallback closes every remaining row',async t=>{
  const originalFetchLiveCatalog=liveAdapter.fetchLiveCatalog;
  t.after(()=>{liveAdapter.fetchLiveCatalog=originalFetchLiveCatalog;});
  liveAdapter.fetchLiveCatalog=async()=>({
    events:[
      {id:401,home:'Alpha',away:'Beta'},
      {id:402,home:'Gamma',away:'Delta'},
      {id:403,home:'Epsilon',away:'Zeta'}
    ],
    attempts:[],cache:null,cooldown:null,suppressed:false
  });

  const fixtures=[
    {fixtureId:'f1',homeTeam:'Alpha',awayTeam:'Beta'},
    {fixtureId:'f2',homeTeam:'Gamma',awayTeam:'Delta'},
    {fixtureId:'f3',homeTeam:'Epsilon',awayTeam:'Zeta'}
  ];
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(String(url));
    calls.push(parsed.pathname);
    if(parsed.pathname==='/v3/odds/multi')return response(500,{error:'temporary upstream failure'});
    return response(429,{error:'rate limit'},{'x-ratelimit-reset':String(Math.floor(Date.now()/1000)+60)});
  };

  const result=await prefetch.fetchBet365LivePayloads(
    {BETPRO_ODDS_API_IO_KEY:'secret'},fixtures,fetchImpl,Date.now(),{maxOddsQueries:3}
  );

  assert.deepEqual(calls,['/v3/odds/multi','/v3/odds']);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(result.diagnostics.matches.length,3);
  assert.equal(result.diagnostics.matches.every(Boolean),true);
  assert.equal(result.diagnostics.matches.every(row=>row.bet365Payload===false),true);
  assert.equal(result.diagnostics.matches[0].reason,'odds_api_io_http_429');
  assert.equal(result.diagnostics.matches[1].reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT');
  assert.equal(result.diagnostics.matches[2].reason,'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT');
});
