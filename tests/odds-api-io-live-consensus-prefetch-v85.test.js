const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');

function market(bookmaker){return{name:'TOTAL GOALS',period:'LIVE',updatedAt:'2026-07-25T21:30:00.000Z',odds:[{selection:'over',line:2.5,decimalOdd:bookmaker==='Bet365'?1.92:1.94}]};}
function payload(bookmakers=['Bet365','Winamax FR','SingBet']){return{updatedAt:'2026-07-25T21:30:00.000Z',bookmakers:Object.fromEntries(bookmakers.map(name=>[name,[market(name)]]))};}

test('requests the governed bookmaker basket with Bet365 mandatory',()=>{
  assert.deepEqual(
    prefetch.liveQuoteBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Winamax FR,SingBet'}),
    ['Bet365','Winamax FR','SingBet']
  );
});

test('fetches one reusable multi-bookmaker payload',async()=>{
  const calls=[];
  const result=await prefetch.fetchReusableOddsPayload(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,SingBet'},
    'event-1',
    async url=>{calls.push(url);return{ok:true,status:200,json:async()=>payload()};}
  );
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
  const result=await prefetch.fetchReusableOddsPayload(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,SingBet'},
    'event-2',
    async url=>{
      calls.push(url);
      if(calls.length===1)return{ok:false,status:403,json:async()=>({error:'bookmaker capability'})};
      return{ok:true,status:200,json:async()=>payload(['Bet365'])};
    }
  );
  assert.equal(calls.length,2);
  assert.equal(new URL(calls[1]).searchParams.get('bookmakers'),'Bet365');
  assert.equal(result.mode,'bet365_capability_fallback');
  assert.equal(result.payload.__betproConsensusPrefetch.complete,false);
});

test('does not spend a Bet365 fallback request after rate limiting',async()=>{
  let calls=0;
  await assert.rejects(
    ()=>prefetch.fetchReusableOddsPayload(
      {BETPRO_ODDS_API_IO_KEY:'test'},
      'event-3',
      async()=>{calls+=1;return{ok:false,status:429,json:async()=>({error:'rate limited'})};}
    ),
    /odds_api_io_http_429/
  );
  assert.equal(calls,1);
});
