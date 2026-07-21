import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIVATE_REVIEW_STATUS_KEY,
  FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY,
  hasVerifiedPrivateReceipt,
  persistPrivateReviewStatus,
  readPrivateReviewStatus,
  readFirstVerifiedPrivateReviewStatus,
  publicPickStatus,
} from '../../src/runtime/worker-router.js';

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function verifiedResult(overrides={}){
  return {
    ok:true,
    attempted:true,
    persisted:true,
    reviewRequested:true,
    messageId:12345,
    chatId:-100987,
    ...overrides,
  };
}

test('first verified private Telegram receipt remains immutable across later no-pick and failed attempts', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await persistPrivateReviewStatus(env,verifiedResult());

  const first=await readFirstVerifiedPrivateReviewStatus(env);
  assert.equal(hasVerifiedPrivateReceipt(first),true);
  assert.equal(first.messageReceiptPresent,true);
  assert.equal(first.chatReceiptPresent,true);
  assert.ok(first.firstVerifiedAt);

  await persistPrivateReviewStatus(env,{
    ok:true,
    attempted:false,
    skipped:'no_best_pick',
    reviewRequested:false,
  });
  let current=await readPrivateReviewStatus(env);
  assert.equal(current.skipped,'no_best_pick');
  assert.equal(current.messageReceiptPresent,false);

  await persistPrivateReviewStatus(env,{
    ok:false,
    attempted:true,
    stage:'validation',
    blockers:['MARKET_EVIDENCE_REQUIRED'],
    reviewRequested:false,
  });
  current=await readPrivateReviewStatus(env);
  const preserved=await readFirstVerifiedPrivateReviewStatus(env);
  assert.equal(current.ok,false);
  assert.equal(current.stage,'validation');
  assert.deepEqual(current.blockers,['MARKET_EVIDENCE_REQUIRED']);
  assert.deepEqual(preserved,first);
});

test('later successful receipts update current status but never replace first verified proof', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await persistPrivateReviewStatus(env,verifiedResult({messageId:111,chatId:-111}));
  const first=await readFirstVerifiedPrivateReviewStatus(env);

  await persistPrivateReviewStatus(env,verifiedResult({messageId:222,chatId:-222,idempotent:false}));
  const current=await readPrivateReviewStatus(env);
  const stillFirst=await readFirstVerifiedPrivateReviewStatus(env);

  assert.equal(hasVerifiedPrivateReceipt(current),true);
  assert.deepEqual(stillFirst,first);
  assert.notEqual(current.at,undefined);
});

test('public status exposes receipt proof booleans but never Telegram identifiers', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await env.LIVE_KV.put('scheduler:state:v1',JSON.stringify({
    version:'test',
    status:'completed',
    dryRun:true,
    source:'remote',
    startedAt:'2026-07-21T05:00:00.000Z',
    finishedAt:'2026-07-21T05:00:10.000Z',
    metrics:{eventsReceived:1,opportunitiesAccepted:3,opportunitiesRejected:0,picksReadyForReview:1,bestPickId:'private-id',providerError:null},
  }));
  await persistPrivateReviewStatus(env,verifiedResult());

  const status=await publicPickStatus(env);
  const serialized=JSON.stringify(status);
  assert.equal(status.verifiedPrivateReceiptEver,true);
  assert.equal(status.firstVerifiedPrivateReview.messageReceiptPresent,true);
  assert.equal(status.firstVerifiedPrivateReview.chatReceiptPresent,true);
  assert.equal(status.safety.telegramReceiptIdsExposed,false);
  assert.equal(status.safety.verifiedReceiptProofImmutable,true);
  assert.equal(serialized.includes('12345'),false);
  assert.equal(serialized.includes('-100987'),false);
  assert.equal(serialized.includes('private-id'),false);
});

test('verified receipt key is separate from current attempt key', async () => {
  const env={LIVE_KV:new MemoryKV()};
  await persistPrivateReviewStatus(env,verifiedResult());
  assert.ok(await env.LIVE_KV.get(PRIVATE_REVIEW_STATUS_KEY));
  assert.ok(await env.LIVE_KV.get(FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY));
  assert.notEqual(PRIVATE_REVIEW_STATUS_KEY,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY);
});