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

test('no routine Telegram is pushed without a human-review candidate',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const run='2026-09-06T10:00:00.000Z';
  const status={at:run,prematch:{lastRealRunAt:run,reviewsRequested:0,opportunitiesAccepted:7}};
  let sends=0;
  const result=await mod.notifyPickLaneOperationalStatus({},status,{fetchImpl:async()=>{sends+=1;throw new Error('must not send');}});
  assert.equal(result.ok,true);
  assert.equal(result.notified,false);
  assert.equal(result.skipped,'PREMATCH_NO_HUMAN_REVIEW_ACTION');
  assert.equal(sends,0);
});

test('routine forensic Telegram push is disabled unless explicitly requested',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const status={prematch:{lastRealRunAt:'2026-09-06T10:00:00.000Z',expectedValueDecomposition:{byMarketSelection:[{family:'total_goals',selection:'under',line:2.5,period:'full_match',avgExpectedValuePct:-0.4}]}}};
  let sends=0;
  const result=await mod.notifyLatestPrematchForensicOnce({},status,{fetchImpl:async()=>{sends+=1;throw new Error('must not send');}});
  assert.equal(result.ok,true);
  assert.equal(result.notified,false);
  assert.equal(result.skipped,'PREMATCH_FORENSIC_PUSH_DISABLED');
  assert.equal(sends,0);
});
