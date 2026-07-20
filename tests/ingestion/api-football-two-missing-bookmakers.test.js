const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchApiFootballThirdBookmaker,MAX_CONSENSUS_BOOKMAKERS_PER_JOIN}=require('../../src/ingestion/api-football-third-bookmaker');
const {fetchSelectedBookmakerConsensus,REQUIRED_CONSENSUS_BOOKMAKERS}=require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function event(now){return{id:'67817752',startsAt:new Date(now+60*60*1000).toISOString(),homeTeam:'Alpha United',awayTeam:'Beta City',odds:[]};}
function fixture(kickoff){return{fixture:{id:991,date:kickoff,status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Alpha United'},away:{id:20,name:'Beta City'}}};}
function oddsApiBet365Only(fresh){return{updatedAt:fresh,bookmakers:{Bet365:[{name:'ML',updatedAt:fresh,odds:[{home:2.1,draw:3.2,away:3.4}]}]}};}
function bookmaker(name,home,draw,away){return{id:name,name,bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:String(home)},{value:'Draw',odd:String(draw)},{value:'Away',odd:String(away)}]}]};}
function apiFootballOdds(fresh,bookmakers){return{league:{name:'Test League'},fixture:{id:991},update:fresh,bookmakers};}
function bookmakerNames(odds=[]){return[...new Set(odds.map(row=>row.bookmaker))].sort();}

test('API-Football may add at most two fresh complete bookmakers in one exact-fixture join',async()=>{
  const now=Date.parse('2026-07-21T00:00:00.000Z'),fresh='2026-07-20T23:58:00.000Z',candidate=event(now);
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture(candidate.startsAt)]});
    if(parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh,[
      bookmaker('Pinnacle',2.12,3.18,3.45),
      bookmaker('Betway',2.08,3.25,3.5),
      bookmaker('Fourth Book',2.15,3.1,3.4)
    ])]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,candidate,['Bet365'],{maxBookmakers:99}
  );
  assert.equal(MAX_CONSENSUS_BOOKMAKERS_PER_JOIN,2);
  assert.equal(result.diagnostics.bookmakersRequested,2);
  assert.equal(result.diagnostics.bookmakersAdded,2);
  assert.equal(result.odds.length,6);
  assert.equal(bookmakerNames(result.odds).length,2);
  assert.equal(bookmakerNames(result.odds).includes('Fourth Book'),false);
});

test('reproduced production case reaches three books when Odds-API.io returns Bet365 only',async()=>{
  const now=Date.parse('2026-07-21T00:00:00.000Z'),fresh='2026-07-20T23:58:00.000Z',candidate=event(now),calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers')});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response(oddsApiBet365Only(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[fixture(candidate.startsAt)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh,[
      bookmaker('Pinnacle',2.12,3.18,3.45),
      bookmaker('Betway',2.08,3.25,3.5)
    ])]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test'},
    fetchImpl,
    now,
    [candidate],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );
  assert.equal(REQUIRED_CONSENSUS_BOOKMAKERS,3);
  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,1);
  assert.equal(result.discovery.apiFootballThirdBookmaker.bookmakersAdded,2);
  assert.deepEqual(bookmakerNames(result.events[0].odds),['Bet365','Betway','Pinnacle']);
  assert.equal(result.events[0].odds.length,9);
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,2);
});

test('one additional bookmaker still fails closed when three-bookmaker consensus is not reached',async()=>{
  const now=Date.parse('2026-07-21T00:00:00.000Z'),fresh='2026-07-20T23:58:00.000Z',candidate=event(now);
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response(oddsApiBet365Only(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[fixture(candidate.startsAt)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh,[bookmaker('Pinnacle',2.12,3.18,3.45)])]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test'},
    fetchImpl,
    now,
    [candidate],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.eventsAccepted,0);
  assert.equal(result.discovery.apiFootballThirdBookmaker.bookmakersAdded,1);
  assert.equal(result.discovery.failures[0].reason,'THIRD_BOOKMAKER_UNAVAILABLE');
  assert.deepEqual(result.discovery.failures[0].bookmakersAvailable.sort(),['bet365','pinnacle']);
});