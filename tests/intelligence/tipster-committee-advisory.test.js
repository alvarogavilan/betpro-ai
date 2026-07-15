import test from 'node:test';
import assert from 'node:assert/strict';
import { assessTipsterCommitteeAdvisory } from '../../src/intelligence/tipster-committee-advisory.js';

function consensus(verdict){
  return {ok:true,verdict,safety:{canApprovePick:false},independence:{externalConsensusCannotApprove:true}};
}

test('support never gains approval power',()=>{
  const result=assessTipsterCommitteeAdvisory({consensus:consensus('EXTERNAL_CONSENSUS_SUPPORT')});
  assert.equal(result.ok,true);
  assert.equal(result.effect,'ADVISORY_SUPPORT_ONLY');
  assert.equal(result.safety.canApprovePick,false);
});

test('strong opposition requires explicit committee explanation',()=>{
  const blocked=assessTipsterCommitteeAdvisory({consensus:consensus('EXTERNAL_CONSENSUS_OPPOSE')});
  assert.equal(blocked.ok,false);
  assert.ok(blocked.blockers.includes('EXTERNAL_OPPOSITION_EXPLANATION_REQUIRED'));
  const explained=assessTipsterCommitteeAdvisory({
    consensus:consensus('EXTERNAL_CONSENSUS_OPPOSE'),
    committeeExplanation:'BetPro maintains the thesis because certified live pressure, price movement and team evidence contradict the external view.'
  });
  assert.equal(explained.ok,true);
  assert.equal(explained.effect,'CHALLENGE_REQUIRED');
});

test('fails closed if advisory independence invariants are weakened',()=>{
  const result=assessTipsterCommitteeAdvisory({consensus:{ok:true,verdict:'EXTERNAL_CONSENSUS_SUPPORT',safety:{canApprovePick:true},independence:{externalConsensusCannotApprove:false}}});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('TIPSTER_INDEPENDENCE_INVARIANT_FAILED'));
});
