const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/cached-prematch-review-followup.js?test=${sequence}`);}
class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}

test('cached prematch follow-up delivers an existing governed pick and persists verified receipt proof',async()=>{
  const {followUpCachedPrematchReview,FEED_RESULT_CACHE_KEY,PRIVATE_REVIEW_STATUS_KEY,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV();
  await LIVE_KV.put(FEED_RESULT_CACHE_KEY,JSON.stringify({picks:[{id:'pick-1',eventId:'event-1'}]}));
  const calls=[];
  const result=await followUpCachedPrematchReview(
    {LIVE_KV,BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'25'},
    {handoffRunner:async input=>{calls.push(input);return{ok:true,attempted:true,persisted:true,reviewRequested:true,messageId:123,chatId:'private-chat'};}}
  );
  assert.equal(calls.length,1);
  assert.equal(calls[0].bestPick.id,'pick-1');
  assert.equal(result.reviewRequested,true);
  assert.equal(result.messageReceiptPresent,true);
  assert.equal(result.chatReceiptPresent,true);
  const latest=JSON.parse(await LIVE_KV.get(PRIVATE_REVIEW_STATUS_KEY));
  const first=JSON.parse(await LIVE_KV.get(FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY));
  assert.equal(latest.reviewRequested,true);
  assert.equal(first.reviewRequested,true);
  assert.equal(JSON.stringify(latest).includes('private-chat'),false);
  assert.equal(JSON.stringify(first).includes('123'),false);
});

test('cached prematch follow-up makes no handoff when no cached pick exists',async()=>{
  const {followUpCachedPrematchReview}=await loadModule();
  const LIVE_KV=new MemoryKV();
  let calls=0;
  const result=await followUpCachedPrematchReview({LIVE_KV},{handoffRunner:async()=>{calls+=1;return{};}});
  assert.equal(calls,0);
  assert.equal(result.skipped,'no_cached_prematch_pick');
});
