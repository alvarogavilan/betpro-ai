import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShadowPickRecord, persistShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

function proposal(overrides={}){
  return {
    status:'PENDING_HUMAN_REVIEW',
    candidate:{fixtureId:'fx-1',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z'},
    safety:{humanReviewRequired:true},
    ...overrides
  };
}

class MemoryKV{
  constructor(){this.values=new Map();}
  async get(key){return this.values.get(key) ?? null;}
  async put(key,value){this.values.set(key,value);}
}

test('builds an immutable shadow record only from a pending human-review proposal',()=>{
  const result=buildShadowPickRecord({proposal:proposal(),now:'2026-07-16T12:01:00Z',evidenceHash:'sha256:test'});
  assert.equal(result.ok,true);
  assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(result.record.externalEffectsExecuted,false);
  assert.equal(result.record.humanReviewRequired,true);
});

test('fails closed when proposal is blocked or incomplete',()=>{
  const result=buildShadowPickRecord({proposal:proposal({status:'BLOCKED',candidate:{fixtureId:'fx-1'}})});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('PROPOSAL_NOT_PENDING_HUMAN_REVIEW'),true);
  assert.equal(result.blockers.includes('MARKET_REQUIRED'),true);
});

test('requires LIVE_KV for durable shadow evidence',async()=>{
  const result=await persistShadowPickRecord({}, {proposal:proposal()});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['LIVE_KV_REQUIRED']);
});

test('persists once and refuses silent overwrite',async()=>{
  const LIVE_KV=new MemoryKV();
  const input={proposal:proposal(),recordId:'record-1',now:'2026-07-16T12:01:00Z'};
  const first=await persistShadowPickRecord({LIVE_KV},input);
  const second=await persistShadowPickRecord({LIVE_KV},input);
  assert.equal(first.persisted,true);
  assert.equal(second.persisted,false);
  assert.deepEqual(second.blockers,['SHADOW_RECORD_ALREADY_EXISTS']);
  assert.ok(await LIVE_KV.get('betpro:shadow:picks:latest'));
});
