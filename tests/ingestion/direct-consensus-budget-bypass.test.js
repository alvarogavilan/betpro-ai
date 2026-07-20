const assert=require('node:assert/strict');
const test=require('node:test');
const orchestrator=require('../../src/ingestion/provider-orchestrator');
const bet365Adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {CATALOG_CACHE_KEY}=bet365Adapter;
const {DIRECT_PROVIDER_ID}=require('../../src/ingestion/odds-api-io-direct-consensus-feed');

class MemoryKV{
  constructor(entries={}){this.map=new Map(Object.entries(entries));}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}
function apiBook(name,home,draw,away){return{name,bets:[{name:'Match Winner',values:[{value:'Home',odd:String(home)},{value:'Draw',odd:String(draw)},{value:'Away',odd:String(away)}]}]};}
function setup({peerCount=2}={}){
  const now=Date.now(),fresh=new Date(now-60_000).toISOString(),kickoff=new Date(now+60*60*1000).toISOString();
  const event={id:'direct-event-1',sport:'football',competition:'Test League',startsAt:kickoff,homeTeam:'Alpha United',awayTeam:'Beta City',status:'scheduled'};
  const LIVE_KV=new MemoryKV({[CATALOG_CACHE_KEY]:JSON.stringify({fetchedAt:new Date(now).toISOString(),events:[event]})});
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_PROVIDER_DAILY_BUDGET:'0',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_API_FOOTBALL_KEY:'test',
    LIVE_KV
  };
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,fixture:parsed.searchParams.get('fixture'),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle unavailable'},403);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,Winamax FR')return response({updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.10,3.20,3.40)}});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[{fixture:{id:901,date:kickoff,status:{short:'NS'}},league:{name:'Test League'},teams:{home:{name:'Alpha United'},away:{name:'Beta City'}}}]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'){
      const peers=[apiBook('Pinnacle',2.12,3.18,3.45),apiBook('10Bet',2.08,3.25,3.50)].slice(0,peerCount);
      return response({response:[{fixture:{id:901},league:{name:'Test League'},update:fresh,bookmakers:peers}]});
    }
    throw new Error(`unexpected_request:${url}`);
  };
  return{now,fresh,kickoff,event,env,LIVE_KV,calls,fetchImpl};
}

test('uses one direct bounded consensus attempt when every standard internal budget is zero',async()=>{
  const fixture=setup();
  const result=await orchestrator.orchestrateProviderFetch({env:fixture.env,requestedProvider:'auto',allowRemote:true,fetchImpl:fixture.fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.blocked,false);
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.directProviderId,DIRECT_PROVIDER_ID);
  assert.equal(result.fallbackUsed,true);
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].providerId,DIRECT_PROVIDER_ID);
  assert.equal(result.attempts[0].internalProviderBudgetBypassed,true);
  assert.equal(result.raw.events.length,1);
  assert.deepEqual([...new Set(result.raw.events[0].odds.map(row=>row.bookmaker))].sort(),['10Bet','Bet365','Pinnacle']);
  assert.equal(result.raw.events[0].odds.length,9);
  assert.equal(result.raw.discovery.minimumBookmakersRequired,3);
  assert.equal(result.raw.discovery.bet365Mandatory,true);
  assert.equal(result.providerHealth.every(row=>row.quota.remaining===0||row.providerId==='generic'),true);
  assert.equal(fixture.calls.some(call=>call.method==='PUT'),false);

  let unexpectedCalls=0;
  const cached=await bet365Adapter.fetchBet365PrematchFeed(fixture.env,async()=>{unexpectedCalls++;throw new Error('network_not_expected');},fixture.now+1000);
  assert.equal(unexpectedCalls,0);
  assert.equal(cached.events.length,1);
  assert.equal(new Set(cached.events[0].odds.map(row=>row.bookmaker)).has('Bet365'),true);
});

test('remains blocked when the direct exact fixture has fewer than three complete bookmakers',async()=>{
  const fixture=setup({peerCount:1});
  const result=await orchestrator.orchestrateProviderFetch({env:fixture.env,requestedProvider:'auto',allowRemote:true,fetchImpl:fixture.fetchImpl});
  assert.equal(result.ok,false);
  assert.equal(result.blocked,true);
  assert.equal(result.errorType,'ALL_PROVIDERS_FAILED');
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].providerId,DIRECT_PROVIDER_ID);
  assert.equal(result.attempts[0].ok,false);
  assert.equal(result.raw.events.length,0);
});

test('never bypasses budgets for an explicit provider request or missing direct credentials',async()=>{
  const fixture=setup();
  const explicit=await orchestrator.orchestrateProviderFetch({env:fixture.env,requestedProvider:'api-football',allowRemote:true,fetchImpl:fixture.fetchImpl});
  assert.equal(explicit.blocked,true);
  assert.equal(explicit.attempts.length,0);

  const missing=await orchestrator.orchestrateProviderFetch({env:{...fixture.env,BETPRO_API_FOOTBALL_KEY:''},requestedProvider:'auto',allowRemote:true,fetchImpl:fixture.fetchImpl});
  assert.equal(missing.blocked,true);
  assert.equal(missing.attempts.length,0);
});

test('does not retry a provider that has just returned a real rate limit or auth failure',async()=>{
  const fixture=setup();
  for(const errorType of [orchestrator.ERRORS.RATE_LIMITED,orchestrator.ERRORS.AUTH_ERROR]){
    const result={ok:false,blocked:true,errorType:'ALL_PROVIDERS_FAILED',attempts:[{providerId:'api-football',ok:false,errorType}],raw:{source:'blocked',events:[]}};
    assert.equal(orchestrator.directBlockedByAttempt(result),true);
    assert.equal(orchestrator.directEligible(result,{env:fixture.env,requestedProvider:'auto',allowRemote:true}),false);
    let calls=0;
    const recovered=await orchestrator.recoverWithDirectConsensus(result,{env:fixture.env,requestedProvider:'auto',allowRemote:true,fetchImpl:async()=>{calls++;throw new Error('not_expected');}});
    assert.equal(recovered,result);
    assert.equal(calls,0);
  }
});
