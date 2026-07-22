const test=require('node:test');
const assert=require('node:assert/strict');
const {handoffBestPickToPrivateReview,pendingReviewFreshness,LATEST_SHADOW_POINTER_KEY}=require('../../src/orchestration/pick-review-handoff');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function pendingRecord(overrides={}){
  return{
    recordId:'pending-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-22T08:00:00.000Z',observedAt:'2026-07-22T09:55:00.000Z',
    publication:{homeTeam:'Local',awayTeam:'Visitante',kickoff:'2026-07-22T12:00:00.000Z',live:false,status:'PRE_MATCH'},
    telegram:{sent:false,reviewRequested:false},auditTrail:[],...overrides
  };
}
async function seed(runtime,record){
  const key=`betpro:shadow:picks:${record.recordId}`;
  await runtime.put(key,JSON.stringify(record));
  await runtime.put(LATEST_SHADOW_POINTER_KEY,JSON.stringify({key,recordId:record.recordId,state:record.state,createdAt:record.createdAt}));
  return key;
}

test('a no-pick cycle recovers a fresh pending prematch review and persists the Telegram receipt',async()=>{
  const LIVE_KV=new MemoryKV(),record=pendingRecord(),key=await seed(LIVE_KV,record);let sends=0;
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:null,options:{now:'2026-07-22T10:00:00.000Z'},
    dependencies:{sendPendingReviewTelegram:async(_env,value,receivedKey)=>{sends+=1;assert.equal(value.recordId,'pending-1');assert.equal(receivedKey,key);return{ok:true,messageId:9001,chatId:'-100-private',reviewId:'review-1'};}}
  });
  assert.equal(result.ok,true);
  assert.equal(result.recoveredPendingReview,true);
  assert.equal(result.reviewRequested,true);
  assert.equal(result.messageId,9001);
  assert.equal(sends,1);
  const stored=JSON.parse(await LIVE_KV.get(key));
  assert.equal(stored.telegram.reviewMessageId,9001);
  assert.equal(stored.telegram.reviewChatId,'-100-private');
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_RETRIED_FROM_PENDING');
});

test('an expired LIVE pending review remains fail-closed and is never sent',async()=>{
  const LIVE_KV=new MemoryKV(),record=pendingRecord({observedAt:'2026-07-22T09:30:00.000Z',publication:{homeTeam:'Local',awayTeam:'Visitante',live:true,status:'LIVE'}});await seed(LIVE_KV,record);let sends=0;
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:null,options:{now:'2026-07-22T10:00:00.000Z'},
    dependencies:{sendPendingReviewTelegram:async()=>{sends+=1;return{ok:true,messageId:1,chatId:'x'};}}
  });
  assert.equal(result.ok,true);
  assert.equal(result.attempted,false);
  assert.equal(result.skipped,'pending_review_not_fresh');
  assert.ok(result.blockers.includes('LIVE_PENDING_REVIEW_EXPIRED'));
  assert.equal(sends,0);
});

test('prematch recovery blocks events that already started or are more than 24 hours away',()=>{
  const started=pendingReviewFreshness(pendingRecord({publication:{kickoff:'2026-07-22T09:59:00.000Z',live:false,status:'PRE_MATCH'}}),{}, {now:'2026-07-22T10:00:00.000Z'});
  const distant=pendingReviewFreshness(pendingRecord({publication:{kickoff:'2026-07-23T10:00:01.000Z',live:false,status:'PRE_MATCH'}}),{}, {now:'2026-07-22T10:00:00.000Z'});
  assert.ok(started.blockers.includes('PREMATCH_EVENT_ALREADY_STARTED'));
  assert.ok(distant.blockers.includes('PREMATCH_OUTSIDE_24H_WINDOW'));
});

test('a pending record with a real receipt stays idempotent',async()=>{
  const LIVE_KV=new MemoryKV(),record=pendingRecord({telegram:{reviewRequested:true,reviewMessageId:77,reviewChatId:'-100'}});await seed(LIVE_KV,record);let sends=0;
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:null,options:{now:'2026-07-22T10:00:00.000Z'},
    dependencies:{sendPendingReviewTelegram:async()=>{sends+=1;}}
  });
  assert.equal(result.idempotent,true);
  assert.equal(result.messageId,77);
  assert.equal(result.chatId,'-100');
  assert.equal(sends,0);
});