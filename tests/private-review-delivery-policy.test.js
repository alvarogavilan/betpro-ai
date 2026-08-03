import test from 'node:test';
import assert from 'node:assert/strict';
import {privateReviewFingerprint,privateReviewNotificationKey,reservePrivateReviewNotification,confirmPrivateReviewNotification} from '../src/operations/private-review-delivery-policy.js';

function memoryKv(){
  const store=new Map();
  return {
    store,
    async get(key){ return store.get(key)??null; },
    async put(key,value){ store.set(key,value); },
    async delete(key){ store.delete(key); }
  };
}

const NOW=Date.parse('2026-07-20T15:00:00.000Z');
const publication={homeTeam:'Incheon United',awayTeam:'Jeonbuk Hyundai Motors',kickoff:'2026-07-20T16:00:00.000Z',market:'match_winner',selection:'away',odds:2.25,live:false};

test('same sporting opportunity keeps one fingerprint across different record ids',()=>{
  const first=privateReviewFingerprint({recordId:'record-a',fixtureId:'fixture-77'},publication);
  const second=privateReviewFingerprint({recordId:'record-b',fixtureId:'fixture-77'},publication);
  assert.equal(first,second);
  assert.match(privateReviewNotificationKey({fixtureId:'fixture-77'},publication),/^betpro:telegram:review-notified:/);
});

test('reserves once and blocks repeated review delivery',async()=>{
  const LIVE_KV=memoryKv(),env={LIVE_KV};
  const first=await reservePrivateReviewNotification(env,{recordId:'record-a',fixtureId:'fixture-77'},publication,{nowMs:NOW});
  const second=await reservePrivateReviewNotification(env,{recordId:'record-b',fixtureId:'fixture-77'},publication,{nowMs:NOW});
  assert.equal(first.duplicate,false);
  assert.equal(second.ok,false);
  assert.equal(second.inProgress,true);
  assert.equal(second.error,'REVIEW_NOTIFICATION_IN_PROGRESS');
  assert.equal(first.fingerprint,second.fingerprint);
});

test('different market or line remains a distinct review',()=>{
  const base=privateReviewFingerprint({fixtureId:'fixture-77'},publication);
  assert.notEqual(base,privateReviewFingerprint({fixtureId:'fixture-77'},{...publication,market:'totals',selection:'over',line:2.5}));
});

test('a moved quote for the same fixture/market/selection/line never produces a second private review notification',async()=>{
  const base=privateReviewFingerprint({fixtureId:'fixture-77'},publication);
  assert.equal(base,privateReviewFingerprint({fixtureId:'fixture-77'},{...publication,odds:2.4}));
  const LIVE_KV=memoryKv(),env={LIVE_KV};
  const first=await reservePrivateReviewNotification(env,{recordId:'record-a',fixtureId:'fixture-77'},publication,{nowMs:NOW});
  assert.equal(first.duplicate,false);
  await confirmPrivateReviewNotification(env,first,{messageId:321,chatId:'654'},{nowMs:NOW});
  const movedOdds=await reservePrivateReviewNotification(env,{recordId:'record-b',fixtureId:'fixture-77'},{...publication,odds:2.4},{nowMs:NOW+60_000});
  assert.equal(movedOdds.duplicate,true);
  assert.equal(movedOdds.delivered,true);
  assert.equal(movedOdds.messageId,321);
  assert.equal(first.fingerprint,movedOdds.fingerprint);
});
