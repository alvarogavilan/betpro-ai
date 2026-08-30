const test=require('node:test');
const assert=require('node:assert/strict');

const liveAdapter=require('../../src/ingestion/odds-api-io-bet365-live-adapter.js');
const prefetch=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

function jsonResponse(status,body,headers={}){
  return{
    ok:status>=200&&status<300,
    status,
    headers:{get(name){return headers[String(name).toLowerCase()]||headers[name]||null;}},
    async json(){return body;}
  };
}

test('fetchReusableOddsPayloadBatch fetches up to 10 events with one multi-odds request',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(String(url));
    return jsonResponse(200,[
      {id:101,bookmakers:{Bet365:[],Unibet:[],Betway:[]}},
      {id:102,bookmakers:{Bet365:[],Unibet:[],Betway:[]}},
      {id:103,bookmakers:{Bet365:[],Unibet:[],Betway:[]}}
    ]);
  };
  const result=await prefetch.fetchReusableOddsPayloadBatch({BETPRO_ODDS_API_IO_KEY:'secret'},[101,102,103],fetchImpl);
  assert.equal(calls.length,1);
  const url=new URL(calls[0]);
  assert.equal(url.pathname,'/v3/odds/multi');
  assert.equal(url.searchParams.get('eventIds'),'101,102,103');
  assert.match(url.searchParams.get('bookmakers'),/Bet365/);
  assert.equal(result.payloadsByEventId.size,3);
  assert.equal(result.payloadsByEventId.get('101').mode,'governed_consensus_multi');
  assert.equal(result.payloadsByEventId.get('101').payload.__betproConsensusPrefetch.complete,true);
});

test('multi-odds keeps the existing Bet365-only capability fallback',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(String(url));
    if(calls.length===1)return jsonResponse(403,{error:'bookmaker capability'});
    return jsonResponse(200,[{id:201,bookmakers:{Bet365:[]}}]);
  };
  const result=await prefetch.fetchReusableOddsPayloadBatch({BETPRO_ODDS_API_IO_KEY:'secret'},[201],fetchImpl);
  assert.equal(calls.length,2);
  assert.equal(new URL(calls[1]).searchParams.get('bookmakers'),'Bet365');
  assert.equal(result.payloadsByEventId.get('201').fallbackUsed,true);
  assert.equal(result.payloadsByEventId.get('201').mode,'bet365_capability_fallback_multi');
});

test('fetchBet365LivePayloads recovers three matched LIVE fixtures with one provider odds request',async t=>{
  const originalFetchLiveCatalog=liveAdapter.fetchLiveCatalog;
  t.after(()=>{liveAdapter.fetchLiveCatalog=originalFetchLiveCatalog;});
  liveAdapter.fetchLiveCatalog=async()=>({
    events:[
      {id:301,home:'Alpha',away:'Beta'},
      {id:302,home:'Gamma',away:'Delta'},
      {id:303,home:'Epsilon',away:'Zeta'}
    ],
    attempts:[],
    cache:null,
    cooldown:null,
    suppressed:false
  });
  const fixtures=[
    {fixtureId:'f1',homeTeam:'Alpha',awayTeam:'Beta'},
    {fixtureId:'f2',homeTeam:'Gamma',awayTeam:'Delta'},
    {fixtureId:'f3',homeTeam:'Epsilon',awayTeam:'Zeta'}
  ];
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(String(url));
    const parsed=new URL(String(url));
    assert.equal(parsed.pathname,'/v3/odds/multi');
    return jsonResponse(200,[
      {id:301,bookmakers:{Bet365:[],Unibet:[],Betway:[]}},
      {id:302,bookmakers:{Bet365:[],Unibet:[],Betway:[]}},
      {id:303,bookmakers:{Bet365:[],Unibet:[],Betway:[]}}
    ]);
  };
  const result=await prefetch.fetchBet365LivePayloads({BETPRO_ODDS_API_IO_KEY:'secret'},fixtures,fetchImpl,Date.now(),{maxOddsQueries:1});
  assert.equal(calls.length,1);
  assert.equal(Object.keys(result.payloads).length,3);
  assert.equal(result.diagnostics.oddsQueryCount,1);
  assert.equal(result.diagnostics.oddsBatchRequests,1);
  assert.equal(result.diagnostics.matches.filter(row=>row.bet365Payload===true).length,3);
  assert.equal(result.diagnostics.provider,'odds-api-io-live-consensus-prefetch-v92');
});
