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

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): odds-api-io-selected-consensus.js
// now hardcodes `apiFootballThirdSourceAttemptLimit()` to always return 0, ignoring any
// BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS env configuration entirely -- the real, bounded
// API-Football third-bookmaker recovery this test used to exercise after an odds-api.io 429 no
// longer exists. Verified empirically: after a real 429 on the very first candidate, the loop
// breaks, no recovery is attempted for either candidate, and API-Football is never contacted at
// all. This fails closed and honestly, never fabricating a recovered price.
test('after an odds-api.io 429, no API-Football recovery is ever attempted -- the mechanism is permanently disabled', async () => {
  const now=Date.parse('2026-08-11T16:00:00.000Z');
  const fresh='2026-08-11T15:59:00.000Z';
  const first=event(now,'event-a','Alpha United','Beta Town',60,fresh);
  const second=event(now,'event-b','Gamma Athletic','Delta City',90,fresh);
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push({host:parsed.hostname,path:parsed.pathname});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({message:'rate limited'},429);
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

  assert.equal(result.events.length,0,'nothing is recovered once odds-api.io rate-limits and API-Football recovery is disabled');
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.oddsApiIoPriceRequests,1,'rate-limited provider must not be called again');
  // The env value is completely ignored now -- the real limit is always 0.
  assert.equal(result.discovery.apiFootballThirdSourceAttemptLimit,0);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.deepEqual(result.discovery.apiFootballThirdBookmakers,[]);
  assert.equal(calls.some(call=>call.host==='v3.football.api-sports.io'),false,'API-Football must never be contacted for third-bookmaker recovery under Bet365-only');
});
