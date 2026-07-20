import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHumanReviewDecision,applyHumanReviewDecision} from '../../src/operations/human-review-decision.js';

class MemoryKV{
  constructor(entries=[]){this.values=new Map(entries);}
  async get(key){return this.values.get(key)??null;}
  async put(key,value){this.values.set(key,value);}
}

function pendingRecord(overrides={}){
  return {
    schemaVersion:4,
    recordId:'record-1',
    state:'SHADOW_PENDING_HUMAN_REVIEW',
    humanReviewRequired:true,
    humanReviewApproved:false,
    externalEffectsExecuted:false,
    createdAt:'2026-07-20T08:00:00.000Z',
    auditTrail:[],
    ...overrides
  };
}

test('requires an explicit reviewer, reason and valid decision',()=>{
  const result=buildHumanReviewDecision({recordId:'record-1',decision:'approve'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('HUMAN_REVIEW_REVIEWER_REQUIRED'),true);
  assert.equal(result.blockers.includes('HUMAN_REVIEW_REASON_REQUIRED'),true);
});

test('approves a pending shadow record without executing publication',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(pendingRecord())]]);
  const result=await applyHumanReviewDecision({LIVE_KV},{
    recordId:'record-1',
    decision:'APPROVE',
    reviewer:'alvarogavilan',
    reason:'Evidence and market quote manually verified.',
    decidedAt:'2026-07-20T08:05:00Z'
  });
  assert.equal(result.ok,true);
  assert.equal(result.applied,true);
  assert.equal(result.record.state,'SHADOW_APPROVED');
  assert.equal(result.record.humanReviewApproved,true);
  assert.equal(result.record.humanReviewRequired,false);
  assert.equal(result.record.externalEffectsExecuted,false);
  assert.equal(result.safety.publish,false);
  assert.equal(result.record.auditTrail.at(-1).event,'HUMAN_REVIEW_APPROVED');
  assert.ok(await LIVE_KV.get('betpro:shadow:human-review:record-1'));
});

test('rejects a pending shadow record with a durable reason',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(pendingRecord())]]);
  const result=await applyHumanReviewDecision({LIVE_KV},{
    recordId:'record-1',
    decision:'REJECT',
    reviewer:'alvarogavilan',
    reason:'Late lineup change invalidated the sporting thesis.',
    decidedAt:'2026-07-20T08:06:00Z'
  });
  assert.equal(result.ok,true);
  assert.equal(result.record.state,'SHADOW_REJECTED');
  assert.equal(result.record.humanReviewApproved,false);
  assert.equal(result.record.auditTrail.at(-1).event,'HUMAN_REVIEW_REJECTED');
});

test('is idempotent for the same decision and blocks contradictory overwrite',async()=>{
  const key='betpro:shadow:picks:record-1';
  const decisionKey='betpro:shadow:human-review:record-1';
  const stored={schemaVersion:1,decisionId:'d1',recordId:'record-1',decision:'APPROVE',reviewer:'alvarogavilan',reason:'Verified.',decidedAt:'2026-07-20T08:05:00.000Z',externalEffectsExecuted:false};
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(pendingRecord())],[decisionKey,JSON.stringify(stored)]]);
  const same=await applyHumanReviewDecision({LIVE_KV},{recordId:'record-1',decision:'APPROVE',reviewer:'alvarogavilan',reason:'Verified.',decidedAt:'2026-07-20T08:07:00Z'});
  assert.equal(same.ok,true);
  assert.equal(same.idempotent,true);
  const conflict=await applyHumanReviewDecision({LIVE_KV},{recordId:'record-1',decision:'REJECT',reviewer:'alvarogavilan',reason:'Changed mind.',decidedAt:'2026-07-20T08:08:00Z'});
  assert.equal(conflict.ok,false);
  assert.deepEqual(conflict.blockers,['HUMAN_REVIEW_DECISION_ALREADY_EXISTS']);
});

test('refuses records that are no longer pending review',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(pendingRecord({state:'SHADOW_APPROVED',humanReviewRequired:false}))]]);
  const result=await applyHumanReviewDecision({LIVE_KV},{recordId:'record-1',decision:'APPROVE',reviewer:'alvarogavilan',reason:'Verified.',decidedAt:'2026-07-20T08:09:00Z'});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['SHADOW_RECORD_NOT_PENDING_HUMAN_REVIEW']);
});
