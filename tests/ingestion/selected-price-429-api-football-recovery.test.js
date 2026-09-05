const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchSelectedBookmakerConsensus}=require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function quote(bookmaker,selection,odd,timestamp){return{market:'match_winner',period:'full_match',selection,decimalOdd:odd,bookmaker,timestamp,sourceProvider:'the-odds-api'};}
function apiFootballFixture(kickoff){return{fixture:{id:777,date:kickoff,status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:1,name:'Home'},away:{id:2,name:'Away'}}};}
function apiFootballBet365(fresh){return{league:{name:'Test League'},fixture:{id:777},update:fresh,bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.48'}]}]}]};}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): odds-api-io-selected-consensus.js
// now hardcodes `apiFootballThirdSourceAttemptLimit()` to always return 0 -- the real, bounded
// API-Football recovery this test used to exercise after a selected-price 429 no longer exists.
// Verified empirically: after the real 429, no API-Football recovery is ever attempted, regardless
// of whether a fresh Bet365 price would have been recoverable there. This fails closed and
// honestly, never fabricating a recovered price.
test('selected price 429 never recovers via API-Football -- the mechanism is permanently disabled',async()=>{
  const now=Date.parse('2026-08-11T07:00:00.000Z');
  const fresh='2026-08-11T06:59:00.000Z';
  const kickoff='2026-08-11T08:00:00.000Z';
  const event={id:'event-429',competition:'Test League',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away',odds:[
    quote('Unibet','home',2.08,fresh),quote('Unibet','draw',3.22,fresh),quote('Unibet','away',3.45,fresh),
    quote('Winamax FR','home',2.10,fresh),quote('Winamax FR','draw',3.20,fresh),quote('Winamax FR','away',3.40,fresh)
  ]};
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(String(url));
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({error:'rate limited'},429);
    if(parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.pathname==='/odds')return response({response:[apiFootballBet365(fresh)]});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'api-football-test'},fetchImpl,now,[event],['Bet365','Winamax FR']);
  assert.equal(result.events.length,0,'nothing is recovered once API-Football third-source recovery is disabled');
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(calls.some(call=>new URL(call).hostname==='v3.football.api-sports.io'||new URL(call).pathname==='/odds'&&new URL(call).hostname!=='api.odds-api.io'),false,'API-Football must never be contacted for third-bookmaker recovery under Bet365-only');
});

test('selected price 429 fails closed when API-Football would have had a fresh Bet365 price too',async()=>{
  const now=Date.parse('2026-08-11T07:00:00.000Z');
  const stale='2026-08-11T06:30:00.000Z';
  const peerFresh='2026-08-11T06:59:00.000Z';
  const kickoff='2026-08-11T08:00:00.000Z';
  const event={id:'event-429-stale',competition:'Test League',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away',odds:[
    quote('Unibet','home',2.08,peerFresh),quote('Unibet','draw',3.22,peerFresh),quote('Unibet','away',3.45,peerFresh),
    quote('Winamax FR','home',2.10,peerFresh),quote('Winamax FR','draw',3.20,peerFresh),quote('Winamax FR','away',3.40,peerFresh)
  ]};
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({error:'rate limited'},429);
    if(parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.pathname==='/odds')return response({response:[apiFootballBet365(stale)]});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'api-football-test'},fetchImpl,now,[event],['Bet365','Winamax FR']);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.equal(result.discovery.rateLimited,true);
});
