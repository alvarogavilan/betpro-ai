const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

async function selector(){
  return import(pathToFileURL(path.resolve('src/markets/prematch-multimarket-selector.js')).href);
}

const observedAt='2026-09-06T12:00:00.000Z';
const kickoffAt='2026-09-06T16:00:00.000Z';
function evidence(){
  return{
    sporting:{form:true},
    market:{bet365:true},
    marketSpecific:{exact:true},
    historical:{recentSample:{homeMatches:10,awayMatches:10},sampleSize:20}
  };
}
function candidate(overrides={}){
  return{
    eventId:'az-like-fixture',homeTeam:'Home',awayTeam:'AZ',
    marketFamily:'match_winner',selection:'away',bet365Odds:1.90,modelProbability:0.58,
    bet365Verified:true,evidence:evidence(),committeeApproved:true,vetoes:[],
    evidenceQuality:0.90,marketStability:0.90,observedAt,kickoffAt,...overrides
  };
}

test('same team thesis prefers a materially safer DNB when it keeps meaningful positive value',async()=>{
  const {selectBestPrematchMarket}=await selector();
  const result=selectBestPrematchMarket([
    candidate(),
    candidate({marketFamily:'draw_no_bet',selection:'away',bet365Odds:1.55,modelProbability:0.72,pushProbability:0.25}),
    candidate({marketFamily:'double_chance',selection:'away_or_draw',bet365Odds:1.35,modelProbability:0.78}),
    candidate({marketFamily:'totals',selection:'over',line:2.5,bet365Odds:1.75,modelProbability:0.61})
  ]);
  assert.equal(result.ok,true);
  assert.equal(result.selected.marketFamily,'draw_no_bet');
  assert.equal(result.selected.selection,'away');
  assert.ok(result.selected.lossProbability<0.25,'protected selection should materially reduce red probability');
  assert.ok(result.selected.expectedValue>=0.05,'protection must retain the existing positive-value floor');
  assert.equal(result.safety.protectedMarketPreference,true);
  assert.ok(result.comparison.ranked.some(row=>row.market==='match_winner'));
  assert.ok(result.comparison.ranked.some(row=>row.market==='draw_no_bet'));
  assert.ok(result.comparison.ranked.some(row=>row.market==='double_chance'));
});

test('never buys protection at a bad Bet365 price: weak DNB/DC are rejected even if another market wins overall',async()=>{
  const {selectBestPrematchMarket}=await selector();
  const result=selectBestPrematchMarket([
    candidate(),
    candidate({marketFamily:'draw_no_bet',selection:'away',bet365Odds:1.40,modelProbability:0.70,pushProbability:0.25}),
    candidate({marketFamily:'double_chance',selection:'away_or_draw',bet365Odds:1.20,modelProbability:0.80}),
    candidate({marketFamily:'totals',selection:'over',line:2.5,bet365Odds:1.75,modelProbability:0.61})
  ]);
  assert.equal(result.ok,true);
  assert.notEqual(result.selected.marketFamily,'draw_no_bet');
  assert.notEqual(result.selected.marketFamily,'double_chance');
  assert.ok(result.rejected.some(row=>row.marketFamily==='draw_no_bet'&&row.rejectionReasons.includes('MINIMUM_EXPECTED_VALUE_REQUIRED')));
  assert.ok(result.rejected.some(row=>row.marketFamily==='double_chance'&&row.rejectionReasons.includes('MINIMUM_EXPECTED_VALUE_REQUIRED')));
});
