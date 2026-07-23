const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchSelectedBookmakerConsensus}=require('../../src/ingestion/odds-api-io-selected-consensus');

const {
  GOVERNED_PREMATCH_MARKETS,
  pipelineCanonicalQuote,
  normalizeAllGovernedMarkets,
  governedConsensusMarket,
  completeBookmakersForMarket,
  mergeConsensusOdds
}=adapter;

const nowMs=Date.parse('2026-07-23T00:30:00.000Z');
const fresh='2026-07-23T00:29:00.000Z';
function markets(home,draw,away,bttsYes,bttsNo,over,under){return[
  {name:'ML',updatedAt:fresh,odds:[{home,draw,away}]},
  {name:'BTTS',updatedAt:fresh,odds:[{yes:bttsYes,no:bttsNo}]},
  {name:'Total Goals',updatedAt:fresh,line:2.5,odds:[{over,under,line:2.5}]},
  {name:'Double Chance',updatedAt:fresh,odds:[{selection:'1X',decimalOdd:1.3}]}
];}
function btts(yes,no){return[{name:'BTTS',updatedAt:fresh,odds:[{yes,no}]}];}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}

test('maps internal market families to the exact feed-pipeline contract',()=>{
  assert.equal(pipelineCanonicalQuote({market:'btts',selection:'yes',decimalOdd:1.8}).market,'both_teams_to_score');
  assert.equal(pipelineCanonicalQuote({market:'total_goals',line:2.5,selection:'over',decimalOdd:1.9}).market,'total_goals_over_2_5');
  assert.equal(pipelineCanonicalQuote({market:'total_goals',line:3.5,selection:'over',decimalOdd:2.1}),null);
  assert.equal(pipelineCanonicalQuote({market:'double_chance',selection:'home_or_draw',decimalOdd:1.3}),null);
});

test('normalizes only governed markets for every bookmaker, not Bet365 alone',()=>{
  const payload={updatedAt:fresh,bookmakers:{
    Bet365:markets(2,3,4,1.75,1.95,1.9,1.9),
    'Winamax FR':markets(2.05,3.05,4.05,1.77,1.93,1.92,1.88),
    Pinnacle:markets(2.02,3.08,4.02,1.76,1.94,1.91,1.89)
  }};
  const odds=normalizeAllGovernedMarkets({},payload,nowMs);
  assert.equal(odds.some(row=>row.market==='btts'||row.market==='total_goals'||row.market==='double_chance'),false);
  assert.deepEqual(new Set(odds.map(row=>row.market)),GOVERNED_PREMATCH_MARKETS);
  assert.equal(completeBookmakersForMarket(odds,'match_winner').size,3);
  assert.equal(completeBookmakersForMarket(odds,'both_teams_to_score').size,3);
  assert.equal(completeBookmakersForMarket(odds,'total_goals_over_2_5').size,3);
});

test('accepts a consensus only when Bet365 and two peers are complete in the same market',()=>{
  const complete=[
    ...['home','draw','away'].map(selection=>({bookmaker:'Bet365',market:'match_winner',selection,decimalOdd:2,timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({bookmaker:'Winamax FR',market:'match_winner',selection,decimalOdd:2.1,timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({bookmaker:'Pinnacle',market:'match_winner',selection,decimalOdd:2.2,timestamp:fresh}))
  ];
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],complete)).market,'match_winner');
  const incomplete=complete.filter(row=>!(row.bookmaker==='Pinnacle'&&row.selection==='draw'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],incomplete)),null);
});

test('selected-account recovery accepts complete BTTS consensus without spending API-Football quota',async()=>{
  let apiFootballCalls=0;
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR','Pinnacle']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({updatedAt:fresh,bookmakers:{Bet365:btts(1.75,1.95),'Winamax FR':btts(1.77,1.93),Pinnacle:btts(1.76,1.94)}});
    if(parsed.hostname==='v3.football.api-sports.io')apiFootballCalls++;
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,[{id:'event-1',startsAt:'2026-07-23T01:30:00.000Z',homeTeam:'Home',awayTeam:'Away',odds:[]}],['Bet365','Winamax FR','Pinnacle']);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].consensusMarket,'both_teams_to_score');
  assert.equal(result.discovery.acceptedMarket,'both_teams_to_score');
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.equal(apiFootballCalls,0);
});
