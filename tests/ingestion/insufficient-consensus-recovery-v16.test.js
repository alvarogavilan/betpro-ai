const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {
  selectedConsensusRecoveryReason,
  installSelectedConsensusRecovery
}=require('../../src/ingestion/odds-api-io-selected-consensus');
const {requestRows}=require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200,headers={}){
  const normalized=new Map(Object.entries(headers).map(([key,value])=>[key.toLowerCase(),String(value)]));
  return{ok:status>=200&&status<300,status,headers:{get:name=>normalized.get(String(name).toLowerCase())??null},json:async()=>payload};
}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}
function oneBookPayload(fresh){return{updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4)}};}
function twoBookPayload(fresh){return{updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4),'Winamax FR':moneyline(fresh,2.08,3.22,3.45)}};}
function fixture(kickoff){return{fixture:{id:777,date:kickoff,status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Home'},away:{id:20,name:'Away'}}};}
function apiFootballOdds(fresh){return{league:{name:'Test League'},fixture:{id:777},update:fresh,bookmakers:[{id:42,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.48'}]}]}]};}

test('classifies a successful but shallow provider response as recoverable',()=>{
  assert.equal(selectedConsensusRecoveryReason({capabilityBlocked:false,failures:[{reason:'insufficient_bookmakers'}]}),'INSUFFICIENT_BOOKMAKERS');
  assert.equal(selectedConsensusRecoveryReason({capabilityBlocked:false,failures:[{reason:'stale_quote'}]}),null);
});

test('recovers the production HTTP 200 insufficient-bookmaker response with selected Bet365 peer plus backpressured API-Football peer',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-23T00:30:00.000Z');
  const fresh='2026-07-23T00:29:00.000Z';
  const kickoff='2026-07-23T01:30:00.000Z';
  const productionBasket='Bet365,Winamax FR,SingBet,William Hill,Betway';
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,headers:options.headers||{}});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers===productionBasket)return response(oneBookPayload(fresh));
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[fixture(kickoff)]},200,{'x-ratelimit-limit':'10','x-ratelimit-remaining':'9'});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh)]},200,{'x-ratelimit-limit':'10','x-ratelimit-remaining':'8'});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await adapter.fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_API_FOOTBALL_KEY:'test',
    BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:productionBasket,
    BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
  },fetchImpl,now,[{id:'event-1',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away',odds:[]}]);
  assert.equal(result.events.length,1);
  assert.equal(result.discovery.selectedConsensusRecoveryReason,'INSUFFICIENT_BOOKMAKERS');
  assert.equal(result.discovery.mode,'cross_provider_three_bookmaker_consensus');
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdSourceAttempts,1);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,2);
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').every(call=>call.headers['x-apisports-key']==='test'),true);
});

test('requestRows delegates to the shared request contract with the exact provider headers',async()=>{
  let invocation=null;
  const result=await requestRows('https://v3.football.api-sports.io/fixtures?date=2026-07-23','secret',async()=>{throw new Error('fetch should be delegated');},async args=>{invocation=args;return[{fixture:{id:1}}];});
  assert.equal(result.ok,true);
  assert.equal(result.rows[0].fixture.id,1);
  assert.equal(invocation.headers.accept,'application/json');
  assert.equal(invocation.headers['x-apisports-key'],'secret');
});

test('requestRows reports a shared backpressure rate limit without inventing rows',async()=>{
  const error=new Error('api_football_rate_limited');
  error.rateLimited=true;
  const result=await requestRows('https://v3.football.api-sports.io/fixtures','secret',async()=>response({}),async()=>{throw error;});
  assert.equal(result.ok,false);
  assert.equal(result.rateLimited,true);
  assert.deepEqual(result.rows,[]);
});
