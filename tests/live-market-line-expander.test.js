const test=require('node:test');
const assert=require('node:assert/strict');
const {expandLiveMarketCandidates}=require('../src/intelligence/live-market-line-expander');

test('expands aggregate live signals into multiple exact Bet365 lines',()=>{
  const expanded=expandLiveMarketCandidates([
    {market:'corners_live',selection:'over',evidence:{score:72,signalCount:4,totalCorners:8}},
    {market:'cards_live',selection:'over',evidence:{score:66,signalCount:3,totalCards:3}},
    {market:'shots_live',selection:'over',evidence:{score:70,signalCount:4,totalShots:16}},
    {market:'asian_handicap_live',selection:'home',evidence:{score:74,signalCount:5}}
  ]);
  assert.deepEqual(expanded.filter(item=>item.market==='corners_live').map(item=>item.line),[8.5,9.5,10.5,11.5]);
  assert.deepEqual(expanded.filter(item=>item.market==='cards_live').map(item=>item.line),[3.5,4.5,5.5]);
  assert.deepEqual(expanded.filter(item=>item.market==='shots_live').map(item=>item.line),[16.5,18.5,20.5]);
  assert.deepEqual(expanded.filter(item=>item.market==='asian_handicap_live').map(item=>item.line),[-0.25,-0.5,-0.75]);
  assert.ok(expanded.every(item=>item.modelProbability>0.5));
  assert.ok(expanded.every(item=>item.probabilitySource==='LIVE_EVIDENCE_SCREENING_MODEL_V1'));
});

test('keeps an already exact candidate unchanged and does not invent a missing probability',()=>{
  const candidate={market:'total_goals_live',selection:'over',line:2.5,evidence:{score:80}};
  const [expanded]=expandLiveMarketCandidates([candidate]);
  assert.deepEqual(expanded,candidate);
  assert.equal(expanded.modelProbability,undefined);
});

test('adds an evidence probability to non-line markets without changing their identity',()=>{
  const [expanded]=expandLiveMarketCandidates([{market:'next_goal',selection:'home',evidence:{score:68,signalCount:3}}]);
  assert.equal(expanded.market,'next_goal');
  assert.equal(expanded.selection,'home');
  assert.ok(expanded.modelProbability>0.5);
});
