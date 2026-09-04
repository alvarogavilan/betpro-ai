const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { fetchSelectedBookmakerConsensus } = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy, all lanes): this test used to prove
// that a Bet365-only event still missing a full 3-bookmaker consensus would be completed by
// spending a real, bounded API-Football lookup for a second/third peer bookmaker
// (apiFootballThirdSourceAttempts). Under Bet365-only pricing that whole mechanism is retired --
// odds-api-io-selected-consensus.js now hardcodes its API-Football third-source attempt limit to 0
// (apiFootballThirdSourceAttemptLimit() => 0), and Bet365's own complete match_winner selections
// are sufficient on their own, so the cross-provider completion path is never even reached. This
// directly protects the real API-Football daily quota (the same quota that ran out mid-evening on
// 2026-09-03 per issue #837) from being spent on peer-bookmaker completion that Bet365-only no
// longer needs. Verified empirically: with this exact fixture, api-sports.io is never contacted.
test('completes Bet365-only event from Bet365 alone; never spends API-Football quota on peer completion',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z');
  const fresh='2026-07-20T18:59:00.000Z';
  const kickoff='2026-07-20T20:00:00.000Z';
  const event={id:'event-1',startsAt:kickoff,homeTeam:'Real Betis',awayTeam:'Sevilla FC'};
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4)}});
    // These API-Football handlers exist only to prove they are never actually reached below --
    // if this mechanism were ever wrongly re-triggered, hitting either of these would surface
    // real, plausible-looking data instead of failing loudly, so the explicit call-count
    // assertions at the end of this test are the real safety net, not this branch's absence.
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[{fixture:{id:777,date:kickoff,status:{short:'NS'},referee:'Referee'},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Real Betis Balompie'},away:{id:20,name:'Sevilla'}}}]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[{league:{id:1,name:'Test League'},fixture:{id:777},update:fresh,bookmakers:[
      {id:2,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.45'}]}]},
      {id:3,name:'10Bet',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.08'},{value:'Draw',odd:'3.25'},{value:'Away',odd:'3.50'}]}]}
    ]}]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'key-a',BETPRO_API_FOOTBALL_KEY:'key-b',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [event],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.equal(result.discovery.acceptedMarket,'match_winner');
  // The whole point of this test: zero API-Football spend, even though this event is genuinely
  // still "thirdBookmakerRequired" by the old accounting and real peer bookmakers exist that
  // the old code would have fetched.
  assert.equal(result.discovery.apiFootballThirdSourceAttemptLimit,0);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.equal(result.discovery.apiFootballThirdBookmaker,null);
  assert.deepEqual(result.discovery.apiFootballThirdBookmakers,[]);
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,0,'API-Football must never be contacted once Bet365 alone is sufficient');
  assert.equal(calls.filter(call=>call.host==='api.odds-api.io').length,2,'exactly one selected-bookmakers roster call plus one Bet365-only odds call');
  // The accepted event's odds contain ONLY Bet365 -- no peer bookmaker (real or API-Football
  // recovered) is present, matching the global Bet365-only pricing policy.
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))],['Bet365']);
  const moneylineRows=result.events[0].odds.filter(row=>row.market==='match_winner');
  assert.ok(moneylineRows.length>=3);
  assert.deepEqual(new Set(moneylineRows.map(row=>row.selection)),new Set(['home','draw','away']));
  assert.ok(moneylineRows.every(row=>row.bookmaker==='Bet365'));
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});
