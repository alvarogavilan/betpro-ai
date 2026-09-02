import test from 'node:test';
import assert from 'node:assert/strict';
import { observations, fingerprint } from '../../src/operations/live-observation-learning.js';

test('learning observations are prospectively frozen and deduplicated by exact market identity',()=>{
 const prediction={market:'total_goals',selection:'over',line:2.5,period:'live',odds:1.82,modelProbability:0.51,edge:-0.039,expectedValue:-0.071,selectionEligible:false};
 const records=[
  {at:'2026-09-02T02:33:00Z',blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',candidates:[{fixtureId:'1549758',frozenPredictions:[prediction]}]},
  {at:'2026-09-02T02:34:00Z',blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',candidates:[{fixtureId:'1549758',frozenPredictions:[{...prediction,odds:1.90}]}]}
 ];
 const rows=observations(records);
 assert.equal(rows.length,1);
 assert.equal(rows[0].odds,1.82);
 assert.equal(rows[0].observedAt,'2026-09-02T02:33:00Z');
 assert.equal(rows[0].fingerprint,fingerprint(rows[0]));
});

test('legacy exact-market audit is settled without inventing a missing probability',()=>{
 const rows=observations([{at:'2026-09-02T02:33:00Z',candidates:[{fixtureId:'1549758',verifiedExactMarkets:[{market:'total_goals',selection:'over',line:2.5,period:'live'}]}]}]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].modelProbability,null);
 assert.deepEqual(rows[0].rejectionReasons,['LEGACY_OBSERVATION_PROBABILITY_NOT_PERSISTED']);
});
