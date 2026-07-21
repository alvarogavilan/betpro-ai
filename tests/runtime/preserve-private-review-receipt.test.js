import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIVATE_REVIEW_STATUS_KEY,
  hasVerifiedPrivateReceipt,
  persistPrivateReviewStatus,
  readPrivateReviewStatus,
} from '../../src/runtime/worker-router.js';

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

test('verified private Telegram receipt survives later no-best-pick cron cycles', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await persistPrivateReviewStatus(env,{
    ok:true,
    attempted:true,
    persisted:true,
    reviewRequested:true,
    messageId:12345,
    chatId:-100987,
  });
  const verified=await readPrivateReviewStatus(env);
  assert.equal(hasVerifiedPrivateReceipt(verified),true);
  assert.equal(verified.messageReceiptPresent,true);
  assert.equal(verified.chatReceiptPresent,true);

  await persistPrivateReviewStatus(env,{
    ok:true,
    attempted:false,
    skipped:'no_best_pick',
    reviewRequested:false,
  });
  const preserved=await readPrivateReviewStatus(env);
  assert.equal(hasVerifiedPrivateReceipt(preserved),true);
  assert.equal(preserved.messageReceiptPresent,true);
  assert.equal(preserved.chatReceiptPresent,true);
  assert.notEqual(preserved.skipped,'no_best_pick');
});

test('a later attempted handoff can replace prior receipt proof with its current audited result', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await env.LIVE_KV.put(PRIVATE_REVIEW_STATUS_KEY,JSON.stringify({
    attempted:true,
    ok:true,
    reviewRequested:true,
    messageReceiptPresent:true,
    chatReceiptPresent:true,
  }));
  await persistPrivateReviewStatus(env,{
    ok:false,
    attempted:true,
    stage:'validation',
    blockers:['MARKET_EVIDENCE_REQUIRED'],
    reviewRequested:false,
  });
  const current=await readPrivateReviewStatus(env);
  assert.equal(current.attempted,true);
  assert.equal(current.ok,false);
  assert.equal(current.stage,'validation');
  assert.deepEqual(current.blockers,['MARKET_EVIDENCE_REQUIRED']);
});
