const assert=require('node:assert/strict');
const test=require('node:test');
const {
  MAX_ADDITIONAL_BOOKMAKERS,
  requestedAdditionalBookmakers,
  fetchApiFootballThirdBookmaker
}=require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
const NOW=Date.parse('2026-07-20T20:00:00.000Z');
const KICKOFF='2026-07-20T21:00:00.000Z';
function event(){return{id:'event-1',startsAt:KICKOFF,homeTeam:'Alpha United',awayTeam:'Beta City',odds:[]};}
function fixture(){return{fixture:{id:901,date:KICKOFF,status:{short:'NS'}},league:{name:'Test League'},teams:{home:{name:'Alpha United'},away:{name:'Beta City'}}};}
function bookmaker(name,home,draw,away){return{name,bets:[{name:'Match Winner',values:[{value:'Home',odd:String(home)},{value:'Draw',odd:String(draw)},{value:'Away',odd:String(away)}]}]};}
function oddsRow(bookmakers){return{fixture:{id:901},league:{name:'Test League'},update:'2026-07-20T19:58:00.000Z',bookmakers};}

test('additional bookmaker requirement is bounded between one and two',()=>{
  assert.equal(MAX_ADDITIONAL_BOOKMAKERS,2);
  assert.equal(requestedAdditionalBookmakers({}),1);
  assert.equal(requestedAdditionalBookmakers({requiredBookmakers:2}),2);
  assert.equal(requestedAdditionalBookmakers({requiredBookmakers:99}),2);
});

test('returns two distinct fresh complete bookmakers when only Bet365 is already present',async()=>{
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds')return response({response:[oddsRow([
      bookmaker('Bet365',2.10,3.20,3.40),
      bookmaker('Pinnacle',2.12,3.18,3.45),
      bookmaker('10Bet',2.08,3.25,3.50),
      {name:'Incomplete',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.20'},{value:'Away',odd:'3.30'}]}]}
    ])]});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,NOW,event(),['Bet365'],{requiredBookmakers:2}
  );
  assert.equal(result.diagnostics.requiredBookmakers,2);
  assert.equal(result.diagnostics.bookmakersReturned,2);
  assert.deepEqual([...result.diagnostics.bookmakers].sort(),['10Bet','Pinnacle']);
  assert.equal(result.odds.length,6);
  assert.deepEqual([...new Set(result.odds.map(row=>row.bookmaker))].sort(),['10Bet','Pinnacle']);
  for(const name of ['10Bet','Pinnacle'])assert.deepEqual(result.odds.filter(row=>row.bookmaker===name).map(row=>row.selection).sort(),['away','draw','home']);
  assert.equal(result.event.apiFootballFixture.fixture.id,901);
});

test('fails closed when two additional bookmakers are required but only one is complete',async()=>{
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds')return response({response:[oddsRow([bookmaker('Pinnacle',2.12,3.18,3.45)])]});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,NOW,event(),['Bet365'],{requiredBookmakers:2}
  );
  assert.equal(result.event,null);
  assert.equal(result.odds.length,0);
  assert.equal(result.diagnostics.bookmakersReturned,0);
  assert.equal(result.diagnostics.failures[0].reason,'API_FOOTBALL_ADDITIONAL_BOOKMAKERS_INSUFFICIENT');
  assert.equal(result.diagnostics.failures[0].requiredBookmakers,2);
  assert.equal(result.diagnostics.failures[0].availableFreshBookmakers,1);
});
