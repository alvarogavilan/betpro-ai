import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PRIVATE_REVIEW_STATUS_KEY,
  redactedPrivateReviewStatus,
  persistPrivateReviewStatus,
  readPrivateReviewStatus,
  publicPickStatus
} from '../../src/runtime/worker-router.js';

class MemoryKV {
  constructor(){ this.values=new Map(); }
  async get(key){ return this.values.get(key)??null; }
  async put(key,value){ this.values.set(key,value); }
}

test('private Telegram receipt is persisted only as redacted operational evidence',async()=>{
  const env={LIVE_KV:new MemoryKV()};
  const raw={ok:true,attempted:true,persisted:true,reviewRequested:true,messageId:987654,chatId:-1001234567890,recordId:'secret-record',safety:{humanReviewRequired:true}};
  await persistPrivateReviewStatus(env,raw);
  const stored=await readPrivateReviewStatus(env);
  assert.equal(stored.ok,true);
  assert.equal(stored.persisted,true);
  assert.equal(stored.reviewRequested,true);
  assert.equal(stored.messageReceiptPresent,true);
  assert.equal(stored.chatReceiptPresent,true);
  assert.equal('messageId' in stored,false);
  assert.equal('chatId' in stored,false);
  assert.equal('recordId' in stored,false);
  assert.ok(env.LIVE_KV.values.has(PRIVATE_REVIEW_STATUS_KEY));
});

test('redacted private review failure keeps only bounded blocker metadata',()=>{
  const redacted=redactedPrivateReviewStatus({ok:false,attempted:true,stage:'private_telegram_review',error:'TELEGRAM_REVIEW_SEND_FAILED',blockers:Array.from({length:15},(_,index)=>`BLOCKER_${index}`),messageId:null,chatId:null,candidate:{home:'secret'}});
  assert.equal(redacted.messageReceiptPresent,false);
  assert.equal(redacted.chatReceiptPresent,false);
  assert.equal(redacted.blockers.length,10);
  assert.equal('candidate' in redacted,false);
});

test('public pick status combines scheduler aggregates with redacted handoff only',async()=>{
  const env={LIVE_KV:new MemoryKV(),BETPRO_CRON_ENABLED:'true',BETPRO_FEED_PROVIDER_ENABLED:'false'};
  await env.LIVE_KV.put('scheduler:state:v1',JSON.stringify({status:'completed',source:'fixture',dryRun:true,finishedAt:'2026-07-21T03:00:00.000Z',metrics:{eventsReceived:3,opportunitiesAccepted:2,opportunitiesRejected:1,picksReadyForReview:1,bestPickId:'secret-pick',providerError:null}}));
  await env.LIVE_KV.put(PRIVATE_REVIEW_STATUS_KEY,JSON.stringify({ok:true,attempted:true,persisted:true,reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true}));
  const status=await publicPickStatus(env);
  assert.equal(status.metrics.bestPickPresent,true);
  assert.equal(status.privateReview.messageReceiptPresent,true);
  assert.equal(status.privateReview.chatReceiptPresent,true);
  assert.equal(status.safety.telegramReceiptIdsExposed,false);
  assert.equal(JSON.stringify(status).includes('secret-pick'),false);
});

test('worker router preserves the GET-only public pick status route',()=>{
  const wrapper=fs.readFileSync('src/runtime/worker-router.js','utf8');
  const base=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  assert.match(wrapper,/url\.pathname==='\/api\/operations\/pick-status'/);
  assert.match(wrapper,/request\.method!=='GET'/);
  assert.match(wrapper,/method_not_allowed/);
  assert.match(base,/persistPrivateReviewStatus\(env,privateReviewHandoff\)/);
});