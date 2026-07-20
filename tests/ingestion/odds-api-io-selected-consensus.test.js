const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { orchestrateProviderFetch } = require('../../src/ingestion/provider-orchestrator');
const {
  extractSelectedBookmakers,
  selectedConsensusNames,
  fetchSelectedBookmakerConsensus,
  installSelectedConsensusRecovery
} = require('../../src/ingestion/odds-api-io-selected-consensus');

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}
function response(payload,status=200){
  return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};
}
function moneyline(updatedAt,home,draw,away){
  return [{name:'ML',updatedAt,odds:[{home,draw,away}]}];
}
function event(now){
  return {id:'event-1',startsAt:new Date(now+60*60*1000).toISOString(),homeTeam:'Home',awayTeam:'Away'};
}
function selectedPayload(){ return {selectedBookmakers:['Bet365','Unibet','Betway']}; }
function consensusPayload(fresh){
  return {updatedAt:fresh,bookmakers:{
    Bet365:moneyline(fresh,2.1,3.2,3.4),
    Unibet:moneyline(fresh,2.05,3.25,3.5),
    Betway:moneyline(fresh,2.15,3.1,3.35)
  }};
}
function twoBookPayload(fresh){
  return {updatedAt:fresh,bookmakers:{
    Bet365:moneyline(fresh,2.1,3.2,3.4),
    'Winamax FR':moneyline(fresh,2.08,3.22,3.45)
  }};
}
function apiFootballFixture(kickoff){
  return {fixture:{id:777,date:kickoff},league:{name:'Test League'},teams:{home:{name:'Home'},away:{name:'Away'}}};
}
function apiFootballOdds(fresh){
  return {league:{name:'Test League'},fixture:{id:777},update:fresh,bookmakers:[{
    id:42,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[
      {value:'Home',odd:'2.12'},
      {value:'Draw',odd:'3.18'},
      {value:'Away',odd:'3.48'}
    ]}]
  }]};
}

test('extracts selected bookmaker names from supported response shapes',()=>{
  assert.deepEqual(extractSelectedBookmakers({bookmakers:['Bet365','Unibet','Betway']}),['Bet365','Unibet','Betway']);
  assert.deepEqual(extractSelectedBookmakers({data:{selectedBookmakers:[{name:'Bet365'},{bookmaker:'Unibet'}]}}),['Bet365','Unibet']);
  assert.deepEqual(extractSelectedBookmakers({Bet365:true,Unibet:{selected:true},Other:false}),['Bet365','Unibet']);
  assert.deepEqual(selectedConsensusNames(['Bet365','SingBet','Unibet','Betway'],['bet365','Unibet','Betway','Other']),['bet365','Unibet','Betway']);
});

test('reads account-selected bookmakers and accepts only Bet365 plus two peers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365','Unibet','Betway','Other']});
    return response(consensusPayload(fresh));
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    fetchImpl,
    now,
    [event(now)],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365','Unibet','Betway']);
  assert.equal(result.events[0].odds.length,9);
  assert.equal(new Set(result.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.deepEqual(calls.map(call=>call.method),['GET','GET']);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
  assert.equal(calls[1].bookmakers,'Bet365,Unibet,Betway');
});

test('fails closed when the account has fewer than two usable selected bookmakers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),calls=[];
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push({url,method:options.method||'GET'});return response({bookmakers:['Bet365']});},
    now,
    [event(now)],
    ['Bet365','Unibet','Betway']
  );

  assert.equal(result.events.length,0);
  assert.equal(result.discovery.selectionInsufficient,true);
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365']);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,'GET');
});

test('wrapper recovers a hardcoded bundle 403 with the selected account set',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response(selectedPayload());
    if(bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(bookmakers==='Bet365,Unibet,Betway')return response(consensusPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'},
    fetchImpl,
    now,
    [event(now)]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'account_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.capabilityBlocked,false);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.deepEqual(calls.map(call=>call.bookmakers),[
    'Bet365,SingBet,Unibet,William Hill,Betway',
    null,
    'Bet365,Unibet,Betway'
  ]);
  assert.equal(calls.every(call=>call.method==='GET'),true);
});

test('completes Bet365 and Winamax with one real API-Football bookmaker',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString(),calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh)]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'cross_provider_three_bookmaker_consensus');
  assert.equal(result.discovery.capabilityBlocked,false);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdSourceAttempts,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdBookmaker.bookmaker,'Pinnacle');
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
  assert.equal(result.events[0].odds.length,9);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});

test('provider orchestrator uses selected consensus before Bet365-only fallback',async()=>{
  const now=Date.now(),kickoff=new Date(now+60*60*1000).toISOString(),fresh=new Date(now-60*1000).toISOString(),calls=[];
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1',
    LIVE_KV:new MemoryKV()
  };
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events'))return response([{id:'event-1',date:kickoff,home:'Home',away:'Away',league:{name:'Test League'}}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/'))return response([{key:'soccer_test',group:'Soccer',title:'Test League',active:true,has_outrights:false}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/events'))return response([{id:'peer-1',sport_key:'soccer_test',sport_title:'Test League',commence_time:kickoff,home_team:'Home',away_team:'Away'}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/odds/'))return response({message:'unauthorized'},401);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response(selectedPayload());
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,Unibet,Betway')return response(consensusPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await orchestrateProviderFetch({env,requestedProvider:'the-odds-api',allowRemote:true,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.raw.events.length,1);
  assert.equal(new Set(result.raw.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.equal(result.raw.runtimeDiagnostics.discovery.consensus.selectedBookmakerConsensus.eventsAccepted,1);
  assert.equal(result.raw.runtimeDiagnostics.discovery.bet365Seed??null,null);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});
