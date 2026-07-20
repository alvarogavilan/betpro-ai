const assert = require('node:assert/strict');
const test = require('node:test');
const {
  exactFixtureMatch,
  completeBookmakerGroups,
  fetchApiFootballThirdBookmaker
} = require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function event(){return{id:'odds-event-1',startsAt:'2026-07-20T20:00:00.000Z',homeTeam:'Real Betis',awayTeam:'Sevilla FC',odds:[]};}
function fixture(id=123){return{fixture:{id,date:'2026-07-20T20:00:00.000Z'},league:{name:'Test League'},teams:{home:{name:'Real Betis Balompie'},away:{name:'Sevilla'}}};}
function oddsRow(id=123){return{
  league:{id:1,name:'Test League'},
  fixture:{id},
  update:'2026-07-20T19:58:00.000Z',
  bookmakers:[
    {id:1,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]},
    {id:2,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.45'}]}]},
    {id:3,name:'Incomplete Book',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.00'},{value:'Away',odd:'3.50'}]}]}
  ]
};}

test('matches only the same oriented fixture within twenty minutes',()=>{
  const matched=exactFixtureMatch(event(),[
    {...fixture(1),fixture:{id:1,date:'2026-07-20T19:00:00.000Z'}},
    {fixture:{id:2,date:'2026-07-20T20:00:00.000Z'},teams:{home:{name:'Sevilla'},away:{name:'Real Betis'}}},
    fixture(3)
  ]);
  assert.equal(matched.fixture.id,3);
});

test('selects only complete 1X2 bookmaker groups and excludes existing books',()=>{
  const rows=[
    {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365',timestamp:'2026-07-20T19:58:00Z'},
    {market:'match_winner',selection:'draw',decimalOdd:3.2,bookmaker:'Bet365',timestamp:'2026-07-20T19:58:00Z'},
    {market:'match_winner',selection:'away',decimalOdd:3.4,bookmaker:'Bet365',timestamp:'2026-07-20T19:58:00Z'},
    {market:'match_winner',selection:'home',decimalOdd:2.12,bookmaker:'Pinnacle',timestamp:'2026-07-20T19:59:00Z'},
    {market:'match_winner',selection:'draw',decimalOdd:3.18,bookmaker:'Pinnacle',timestamp:'2026-07-20T19:59:00Z'},
    {market:'match_winner',selection:'away',decimalOdd:3.45,bookmaker:'Pinnacle',timestamp:'2026-07-20T19:59:00Z'},
    {market:'match_winner',selection:'home',decimalOdd:2.0,bookmaker:'Incomplete Book',timestamp:'2026-07-20T19:59:00Z'}
  ];
  const groups=completeBookmakerGroups(rows,['bet365','Winamax FR']);
  assert.equal(groups.length,1);
  assert.equal(groups[0].name,'Pinnacle');
  assert.deepEqual([...groups[0].rows.keys()].sort(),['away','draw','home']);
});

test('joins one real API-Football bookmaker with complete 1X2 odds',async()=>{
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams),headers:options.headers});
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds')return response({response:[oddsRow()]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    Date.parse('2026-07-20T20:00:00.000Z'),
    event(),
    ['Bet365','Winamax FR']
  );
  assert.equal(result.diagnostics.attempted,true);
  assert.equal(result.diagnostics.fixtureMatched,true);
  assert.equal(result.diagnostics.fixtureId,123);
  assert.equal(result.diagnostics.bookmaker,'Pinnacle');
  assert.equal(result.odds.length,3);
  assert.equal(new Set(result.odds.map(row=>row.bookmaker)).size,1);
  assert.deepEqual(result.odds.map(row=>row.selection).sort(),['away','draw','home']);
  assert.deepEqual(calls.map(call=>call.path),['/fixtures','/odds']);
  assert.equal(calls[0].query.date,'2026-07-20');
  assert.equal(calls[1].query.fixture,'123');
  assert.equal(calls.every(call=>call.headers['x-apisports-key']==='test'),true);
});

test('reports API-Football rate limits without inventing a bookmaker',async()=>{
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    async()=>response({errors:{rateLimit:'Too many requests'}},200),
    Date.parse('2026-07-20T20:00:00.000Z'),
    event(),
    ['Bet365','Winamax FR']
  );
  assert.equal(result.event,null);
  assert.equal(result.odds.length,0);
  assert.equal(result.diagnostics.rateLimited,true);
  assert.equal(result.diagnostics.failures[0].reason,'API_FOOTBALL_RATE_LIMITED');
});