import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTipsterProfile,scoreTipsterProfile,buildTipsterConsensus } from '../../src/intelligence/tipster-intelligence-engine.js';

function tipster(id,overrides={}){
  return {
    id,displayName:`Tipster ${id}`,sourceUrl:`https://example.test/${id}`,
    verifiedAt:'2026-07-16T12:00:00.000Z',sampleSize:600,
    roi:0.12,yieldRate:0.09,clv:0.08,transparency:0.95,trackRecordIntegrity:0.98,
    leagues:['LaLiga'],markets:['TOTAL_GOALS'],...overrides
  };
}

test('rejects opaque or statistically weak profiles',()=>{
  const weak=normalizeTipsterProfile(tipster('weak',{sampleSize:12,transparency:0.2}));
  assert.equal(weak.valid,false);
  assert.ok(weak.blockers.includes('INSUFFICIENT_SAMPLE_SIZE'));
  const score=scoreTipsterProfile(tipster('opaque',{transparency:0.4}));
  assert.equal(score.eligible,false);
  assert.ok(score.blockers.includes('LOW_TRANSPARENCY'));
});

test('builds weighted advisory consensus without approval power',()=>{
  const result=buildTipsterConsensus({
    fixtureId:'fixture-1',market:'TOTAL_GOALS',selection:'OVER_2_5',
    observations:[
      {tipster:tipster('a'),stance:'SUPPORT',observedAt:'2026-07-16T12:10:00.000Z',reasoning:'High tempo'},
      {tipster:tipster('b'),stance:'SUPPORT',observedAt:'2026-07-16T12:11:00.000Z',reasoning:'Weak transitions'},
      {tipster:tipster('c'),stance:'OPPOSE',observedAt:'2026-07-16T12:12:00.000Z',reasoning:'Finishing regression'}
    ]
  });
  assert.equal(result.ok,true);
  assert.equal(result.verdict,'EXTERNAL_CONSENSUS_MIXED');
  assert.equal(result.independence.externalConsensusCannotApprove,true);
  assert.equal(result.safety.canApprovePick,false);
  assert.equal(result.safety.humanReviewRequired,true);
});

test('requires at least three eligible observations',()=>{
  const result=buildTipsterConsensus({
    fixtureId:'fixture-2',market:'CORNERS',selection:'OVER_9_5',
    observations:[{tipster:tipster('a'),stance:'SUPPORT',observedAt:'2026-07-16T12:10:00.000Z'}]
  });
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('INSUFFICIENT_ELITE_OBSERVATIONS'));
});
