import assert from 'node:assert/strict';
import test from 'node:test';
import { privateReviewTemporalGate, reservePrivateReviewNotification } from '../src/operations/private-review-delivery-policy.js';

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key)||null; }
  async put(key,value){ this.map.set(key,value); }
  async delete(key){ this.map.delete(key); }
}

const NOW=Date.parse('2026-07-20T15:00:00.000Z');

test('blocks a prematch review after kickoff',()=>{
  const gate=privateReviewTemporalGate({}, { kickoff:'2026-07-19T18:00:00.000Z', live:false }, { nowMs:NOW });
  assert.equal(gate.ok,false);
  assert.equal(gate.reason,'PREMATCH_EVENT_ALREADY_STARTED');
});

test('blocks a prematch review outside the maximum 24 hour window',()=>{
  const gate=privateReviewTemporalGate({}, { kickoff:'2026-07-21T15:00:01.000Z', live:false }, { nowMs:NOW });
  assert.equal(gate.ok,false);
  assert.equal(gate.reason,'PREMATCH_OUTSIDE_24H_WINDOW');
});

test('allows a future prematch review inside 24 hours',()=>{
  const gate=privateReviewTemporalGate({}, { kickoff:'2026-07-21T14:59:59.000Z', live:false }, { nowMs:NOW });
  assert.equal(gate.ok,true);
});

test('expired reviews are treated as suppressed and never reserve a Telegram delivery',async()=>{
  const kv=new MemoryKV();
  const result=await reservePrivateReviewNotification(
    { LIVE_KV:kv },
    { state:'SHADOW_PENDING_HUMAN_REVIEW', recordId:'expired-1' },
    { homeTeam:'France', awayTeam:'England', market:'match_winner', selection:'draw', odds:4, kickoff:'2026-07-18T20:00:00.000Z', live:false },
    { nowMs:NOW }
  );
  assert.equal(result.ok,true);
  assert.equal(result.expired,true);
  assert.equal(result.duplicate,true);
  assert.equal(kv.map.size,0);
});

test('live reviews are not rejected by the prematch horizon gate',()=>{
  const gate=privateReviewTemporalGate({}, { live:true, status:'live', kickoff:'2026-07-20T14:00:00.000Z' }, { nowMs:NOW });
  assert.equal(gate.ok,true);
  assert.equal(gate.live,true);
});
