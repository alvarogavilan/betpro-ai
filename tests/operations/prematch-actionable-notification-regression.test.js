const test=require('node:test');
const assert=require('node:assert/strict');

test('missing PREMATCH EV stays N/D in private forensic text',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const status={prematch:{lastRealRunAt:'2026-09-05T23:07:42.693Z',opportunitiesAccepted:19,nearestBlocker:'MARKET_INCOMPLETE',expectedValueDecomposition:{byMarketSelection:[{
    family:'asian_handicap',selection:'home',line:-0.5,period:'full_match',sampleSize:1,
    avgBetProProbabilityPct:82.05,avgBet365BreakEvenProbabilityPct:71.43,avgEdgePct:10.62,
    avgExpectedValuePct:null,modelEvaluatedNonPositiveCount:0
  }]}}};
  const message=mod.forensicStatusMessage(status);
  assert.match(message,/edge \+10.62%/);
  assert.match(message,/EV N\/D/);
  assert.doesNotMatch(message,/EV 0%/);
});

test('routine PREMATCH aggregate push stays disabled even when review-ready candidates exist',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  assert.equal(mod.shouldPushRoutinePrematchNotification({prematch:{reviewsRequested:0,candidates:0}}),false);
  assert.equal(mod.shouldPushRoutinePrematchNotification({prematch:{reviewsRequested:1,candidates:1}}),false);
});
