const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_THIRD_QUOTE_AGE_MS,
  exactFixtureMatch,
  completeBookmakerGroups,
  fetchApiFootballThirdBookmaker
} = require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function event(id='odds-event-1',kickoff='2026-07-20T20:00:00.000Z'){return{id,startsAt:kickoff,homeTeam:'Real Betis',awayTeam:'Sevilla FC',odds:[]};}
function fixture(id=123,kickoff='2026-07-20T20:00:00.000Z'){return{fixture:{id,date:kickoff,status:{short:'NS'},venue:{name:'Test Ground'},referee:'Test Referee'},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Real Betis Balompie'},away:{id:20,name:'Sevilla'}}};}
function oddsRow(id=123,update='2026-07-20T19:58:00.000Z'){return{
  league:{id:1,name:'Test League'},
  fixture:{id},
  update,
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
  const groups=completeBookmakerGroups(rows,['bet365','Winamax FR'],{nowMs:Date.parse('2026-07-20T20:00:00Z'),maxQuoteAgeMs:MAX_THIRD_QUOTE_AGE_MS});
  assert.equal(groups.length,1);
  assert.equal(groups[0].name,'Pinnacle');
  assert.equal(groups[0].maxObservedQuoteAgeMs,60_000);
  assert.deepEqual([...groups[0].rows.keys()].sort(),['away','draw','home']);
});

test('joins only a fresh real API-Football bookmaker and retains the exact fixture identity',async()=>{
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
  assert.equal(result.diagnostics.quoteTimestamp,'2026-07-20T19:58:00.000Z');
  assert.equal(result.diagnostics.maxQuoteAgeMs,120_000);
  assert.equal(result.odds.length,3);
  assert.equal(new Set(result.odds.map(row=>row.bookmaker)).size,1);
  assert.deepEqual(result.odds.map(row=>row.selection).sort(),['away','draw','home']);
  assert.equal(result.event.apiFootballFixture.fixture.id,123);
  assert.equal(result.event.apiFootballFixture.teams.home.id,10);
  assert.equal(result.event.apiFootballFixture.teams.away.id,20);
  assert.deepEqual(calls.map(call=>call.path),['/fixtures','/odds']);
  assert.equal(calls[0].query.date,'2026-07-20');
  assert.equal(calls[1].query.fixture,'123');
  assert.equal(calls.every(call=>call.headers['x-apisports-key']==='test'),true);
});

test('rejects a complete bookmaker when its source timestamp exceeds fifteen minutes',async()=>{
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds')return response({response:[oddsRow(123,'2026-07-20T19:30:00.000Z')]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    fetchImpl,
    Date.parse('2026-07-20T20:00:00.000Z'),
    event(),
    ['Bet365','Winamax FR']
  );
  assert.equal(result.event,null);
  assert.equal(result.odds.length,0);
  assert.equal(result.diagnostics.completeBookmakers[0].bookmaker,'Pinnacle');
  assert.equal(result.diagnostics.completeBookmakers[0].fresh,false);
  assert.equal(result.diagnostics.failures[0].reason,'API_FOOTBALL_THIRD_BOOKMAKER_QUOTES_STALE');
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
