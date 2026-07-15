import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseFirstPickRun } from '../../src/operations/first-pick-stage-diagnostics.js';

test('identifies readiness as the first blocking stage',()=>{
  const result=diagnoseFirstPickRun({readiness:{ready:false,blockers:['MISSING_CONTEXT_FEED']}});
  assert.equal(result.complete,false);
  assert.equal(result.firstBlockingStage,'READINESS');
  assert.deepEqual(result.blockers,['MISSING_CONTEXT_FEED']);
  assert.equal(result.nextAction,'RESOLVE_READINESS');
});

test('identifies missing Bet365 verified candidate after readiness',()=>{
  const result=diagnoseFirstPickRun({readiness:{ready:true,blockers:[]},verifiedScan:{ok:true,verifiedCandidates:[],blockers:[]}});
  assert.equal(result.firstBlockingStage,'BET365_VERIFIED_RADAR');
  assert.deepEqual(result.blockers,['NO_BET365_VERIFIED_CANDIDATE']);
});

test('reports complete only after immutable shadow persistence',()=>{
  const result=diagnoseFirstPickRun({
    readiness:{ready:true,blockers:[]},
    verifiedScan:{ok:true,verifiedCandidates:[{fixtureId:'1'}]},
    contextualProposal:{ok:true,proposal:{status:'PENDING_HUMAN_REVIEW'}},
    shadowLedger:{ok:true,persisted:true,record:{state:'SHADOW_PENDING_HUMAN_REVIEW'}}
  });
  assert.equal(result.complete,true);
  assert.equal(result.firstBlockingStage,null);
  assert.equal(result.nextAction,'HUMAN_REVIEW_REQUIRED');
  assert.equal(result.safety.telegram,false);
});
