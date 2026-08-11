const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { fetchSelectedBookmakerConsensus } = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function normalizedBookmaker(name,fresh){return[
  {market:'match_winner',selection:'home',decimalOdd:2.10,bookmaker:name,timestamp:fresh,sourceProvider:'the-odds-api'},
  {market:'match_winner',selection:'draw',decimalOdd:3.20,bookmaker:name,timestamp:fresh,sourceProvider:'the-odds-api'},
  {market:'match_winner',selection:'away',decimalOdd:3.40,bookmaker:name,timestamp:fresh,sourceProvider:'the-odds-api'}
];}
function event(now,id,homeTeam,awayTeam,offsetMinutes,fresh){return{
  id,homeTeam,awayTeam,startsAt:new Date(now+offsetMinutes*60*1000).toISOString(),
  odds:[...normalizedBookmaker('Bet365',fresh),...normalizedBookmaker('Winamax FR',fresh)]
};}
function fixture(event,id){return{fixture:{id,date:event.startsAt,status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:id*10,name:event.homeTeam},away:{id:id*10+1,name:event.awayTeam}}};}
function apiFootballOdds(fresh,fixtureId,bookmaker='Pinnacle'){return{league:{name:'Test League'},fixture:{id:fixtureId},update:fresh,bookmakers:[{id:42,name:bookmaker,bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.48'}]}]}]};}

test('after one odds-api.io 429, uses remaining bounded API-Football attempts without another odds-api.io price call',async()=>{
  const now=Date.parse('2026-08-11T16:00:00.000Z');
  const fresh='2026-08-11T15:59:00.000Z';
  const first=event(now,'event-a','Alpha United','Beta Town',60,fresh);
  const second=event(now,'event-b','Gamma Athletic','Delta City',90,fresh);
  const fixtures=[fixture(first,701),fixture(second,702)];
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push({host:parsed.hostname,path:parsed.pathname,eventId:parsed.searchParams.get('eventId'),fixture:parsed.searchParams.get('fixture'),page:parsed.searchParams.get('page')});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({message:'rate limited'},429);
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:fixtures});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'&&parsed.searchParams.get('fixture')==='701')return response({response:[]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'&&parsed.searchParams.get('fixture')==='702')return response({response:[apiFootballOdds(fresh,702)]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS:'4'
    },
    fetchImpl,
    now,
    [first,second],
    ['Bet365','Winamax FR']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'event-b');
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.oddsApiIoPriceRequests,1,'rate-limited provider must not be called again');
  assert.equal(result.discovery.apiFootballThirdSourceAttemptLimit,4);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,2,'second candidate must receive a real recovery attempt');
  assert.deepEqual(result.discovery.apiFootballThirdBookmakers.map(item=>item.eventId),['event-a','event-b']);
  assert.equal(result.discovery.apiFootballThirdBookmakers[1].bookmaker,'Pinnacle');
  assert.equal(calls.filter(call=>call.host==='api.odds-api.io'&&call.path.endsWith('/odds')).length,1);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
});
