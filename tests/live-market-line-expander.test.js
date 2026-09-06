const test=require('node:test');
const assert=require('node:assert/strict');
const {expandLiveMarketCandidates}=require('../src/intelligence/live-market-line-expander');

const byMarket=(items,market)=>items.filter(item=>item.market===market);
const quote=(market,selection,line,period='live')=>({bookmaker:'Bet365',market,selection,line,period,timestamp:'2099-01-01T12:00:00.000Z',decimalOdd:1.9});

test('derives line-bearing LIVE candidates only from exact Bet365 quoted lines',()=>{
  const expanded=expandLiveMarketCandidates([
    {market:'corners_live',selection:'over',evidence:{score:72,signalCount:4,totalCorners:8}},
    {market:'cards_live',selection:'over',evidence:{score:66,signalCount:3,totalCards:3}},
    {market:'shots_live',selection:'over',evidence:{score:70,signalCount:4,totalShots:16}},
    {market:'asian_handicap_live',selection:'home',evidence:{score:74,signalCount:5}}
  ],[
    quote('total_corners','over',9.5),
    quote('total_cards','over',4.5),
    quote('total_shots','over',18.5),
    quote('asian_handicap','home',-0.5)
  ]);
  assert.deepEqual(byMarket(expanded,'corners_live').map(item=>item.line),[9.5]);
  assert.deepEqual(byMarket(expanded,'cards_live').map(item=>item.line),[4.5]);
  assert.deepEqual(byMarket(expanded,'shots_live').map(item=>item.line),[18.5]);
  assert.deepEqual(byMarket(expanded,'asian_handicap_live').map(item=>item.line),[-0.5]);
  assert.ok(expanded.every(item=>item.lineGeneration==='EXACT_FRESH_BET365_QUOTE'));
});

test('never synthesizes a missing LIVE line from score or statistics',()=>{
  const expanded=expandLiveMarketCandidates([{market:'total_goals_live',selection:'over',evidence:{scoreline:{total:2},totalShots:20}}],[]);
  assert.equal(expanded.length,1);
  assert.equal(expanded[0].line,undefined);
  assert.equal(expanded[0].probabilityBlocker,'BET365_LIVE_EXACT_LINE_REQUIRED');
});

test('attaches only an upstream line-specific probability to an exact quoted line',()=>{
  const expanded=expandLiveMarketCandidates([{
    market:'corners_live',selection:'over',evidence:{totalCorners:8},
    lineProbabilities:{'8.5':0.61,'9.5':57},lineProbabilitySource:'LIVE_CORNERS_MODEL_V2'
  }],[quote('total_corners','over',9.5)]);
  assert.equal(expanded.length,1);
  assert.equal(expanded[0].line,9.5);
  assert.equal(expanded[0].modelProbability,0.57);
  assert.equal(expanded[0].probabilitySource,'LIVE_CORNERS_MODEL_V2');
});

test('keeps an already exact candidate unchanged besides the isolated LIVE period',()=>{
  const candidate={market:'total_goals_live',selection:'over',line:3.5,evidence:{score:80}};
  const [expanded]=expandLiveMarketCandidates([candidate]);
  assert.deepEqual(expanded,{...candidate,period:'live'});
  assert.equal(expanded.modelProbability,undefined);
});

test('keeps non-line markets unchanged besides the isolated LIVE period',()=>{
  const candidate={market:'next_goal',selection:'home',evidence:{score:68,signalCount:3}};
  const [expanded]=expandLiveMarketCandidates([candidate]);
  assert.deepEqual(expanded,{...candidate,period:'live'});
});
