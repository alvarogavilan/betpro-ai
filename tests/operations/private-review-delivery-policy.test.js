import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmPrivateReviewNotification,reservePrivateReviewNotification } from '../../src/operations/private-review-delivery-policy.js';

function memoryKv(){
  const store=new Map();
  return {
    async get(key){ return store.get(key) ?? null; },
    async put(key,value){ store.set(key,value); },
    async delete(key){ store.delete(key); },
    store
  };
}

const record={
  recordId:'record-1',
  state:'SHADOW_PENDING_HUMAN_REVIEW',
  fixtureId:'fixture-1',
  market:'match_winner',
  selection:'home',
  odds:2.1
};

for(const live of [true,false]){
  test(`requires a confirmed Telegram receipt before ${live?'live':'prematch'} delivery becomes idempotent`,async()=>{
    const LIVE_KV=memoryKv(),nowMs=Date.parse('2026-07-22T08:00:00.000Z');
    const publication={
      fixtureId:'fixture-1',
      homeTeam:'Betis',
      awayTeam:'Sevilla',
      market:'match_winner',
      selection:'home',
      odds:2.1,
      live,
      kickoff:live ? null : new Date(nowMs+60*60*1000).toISOString()
    };

    const first=await reservePrivateReviewNotification({LIVE_KV},record,publication,{nowMs,leaseSeconds:180});
    const concurrent=await reservePrivateReviewNotification({LIVE_KV},record,publication,{nowMs:nowMs+30_000,leaseSeconds:180});
    const confirmed=await confirmPrivateReviewNotification({LIVE_KV},first,{messageId:321,chatId:'654',reviewId:'review-1'},{nowMs:nowMs+60_000});
    const duplicate=await reservePrivateReviewNotification({LIVE_KV},record,publication,{nowMs:nowMs+90_000,leaseSeconds:180});

    assert.equal(first.ok,true);
    assert.equal(first.duplicate,false);
    assert.equal(concurrent.ok,false);
    assert.equal(concurrent.error,'REVIEW_NOTIFICATION_IN_PROGRESS');
    assert.equal(confirmed.ok,true);
    assert.equal(duplicate.ok,true);
    assert.equal(duplicate.duplicate,true);
    assert.equal(duplicate.delivered,true);
    assert.equal(duplicate.messageId,321);
    assert.equal(duplicate.chatId,'654');
  });
}

test('reclaims a stale legacy reservation without a Telegram receipt',async()=>{
  const LIVE_KV=memoryKv(),publication={fixtureId:'fixture-1',homeTeam:'Betis',awayTeam:'Sevilla',market:'match_winner',selection:'home',odds:2.1,live:true};
  const first=await reservePrivateReviewNotification({LIVE_KV},record,publication,{nowMs:Date.parse('2026-07-22T08:00:00.000Z'),leaseSeconds:60});
  const retry=await reservePrivateReviewNotification({LIVE_KV},record,publication,{nowMs:Date.parse('2026-07-22T08:02:00.000Z'),leaseSeconds:60});
  assert.equal(first.duplicate,false);
  assert.equal(retry.ok,true);
  assert.equal(retry.duplicate,false);
  assert.equal(retry.retry,true);
  assert.notEqual(retry.reservationId,first.reservationId);
});