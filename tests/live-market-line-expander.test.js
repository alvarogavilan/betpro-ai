const test=require('node:test');
const assert=require('node:assert/strict');
const {expandLiveMarketCandidates}=require('../src/intelligence/live-market-line-expander');

const byMarket=(items,market)=>items.filter(item=>item.market===market);

test('expands aggregate live signals into exact Bet365 lines without inventing probabilities',()=>{
  const expanded=expandLiveMarketCandidates([
    {market:'corners_live',selection:'over',evidence:{score:72,signalCount:4,totalCorners:8}},
    {market:'cards_live',selection:'over',evidence:{score:66,signalCount:3,totalCards:3}},
    {market:'shots_live',selection:'over',evidence:{score:70,signalCount:4,totalShots:16}},
    {market:'asian_handicap_live',selection:'home',evidence:{score:74,signalCount:5}}
  ]);
  assert.deepEqual(byMarket(expanded,'corners_live').map(item=>item.line),[8.5,9.5,10.5,11.5]);
  assert.deepEqual(byMarket(expanded,'cards_live').map(item=>item.line),[3.5,4.5,5.5]);
  assert.deepEqual(byMarket(expanded,'shots_live').map(item=>item.line),[16.5,18.5,20.5]);
  // Quarter-ball Asian handicaps require settlement-aware half-win/half-loss EV. The generic
  // binary LIVE pricing path must not synthesize -0.25/-0.75; until that model is validated,
  // expansion is deliberately restricted to the safe half-goal line.
  assert.deepEqual(byMarket(expanded,'asian_handicap_live').map(item=>item.line),[-0.5]);
  assert.ok(expanded.every(item=>item.modelProbability===undefined));
  assert.ok(expanded.every(item=>item.probabilityBlocker==='MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE'));
});

test('attaches only an upstream line-specific probability to the matching exact line',()=>{
  const expanded=expandLiveMarketCandidates([{
    market:'corners_live',
    selection:'over',
    evidence:{totalCorners:8},
    lineProbabilities:{'8.5':0.61,'9.5':57},
    lineProbabilitySource:'LIVE_CORNERS_MODEL_V2'
  }]);
  assert.equal(expanded[0].modelProbability,0.61);
  assert.equal(expanded[1].modelProbability,0.57);
  assert.equal(expanded[0].probabilitySource,'LIVE_CORNERS_MODEL_V2');
  assert.equal(expanded[2].modelProbability,undefined);
  assert.equal(expanded[2].probabilityBlocker,'MODEL_PROBABILITY_REQUIRED_FOR_EXACT_LINE');
});

test('keeps an already exact candidate unchanged (besides the isolated LIVE period) and does not invent a missing probability',()=>{
  const candidate={market:'total_goals_live',selection:'over',line:2.5,evidence:{score:80}};
  const [expanded]=expandLiveMarketCandidates([candidate]);
  // 2026-08-31 (commit e4139e34, "Isolate Bet365 LIVE market periods"): every expanded candidate
  // now carries an explicit period (defaulting to 'live' unless first_half_total_goals_live) so a
  // first-half quote can never verify against a full-live candidate or vice versa.
  assert.deepEqual(expanded,{...candidate,period:'live'});
  assert.equal(expanded.modelProbability,undefined);
});

test('keeps non-line markets unchanged (besides the isolated LIVE period) instead of deriving probability from evidence score',()=>{
  const candidate={market:'next_goal',selection:'home',evidence:{score:68,signalCount:3}};
  const [expanded]=expandLiveMarketCandidates([candidate]);
  assert.deepEqual(expanded,{...candidate,period:'live'});
});
