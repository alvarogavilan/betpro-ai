const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/cached-prematch-review-followup.js?provenance=${sequence}`);}

test('persists cached prematch provenance and candidate count in the public private-review status',async()=>{
  const {followUpCachedPrematchReview,FEED_RESULT_CACHE_KEY,PRIVATE_REVIEW_STATUS_KEY}=await loadModule();
  const values=new Map([[FEED_RESULT_CACHE_KEY,JSON.stringify({bestPick:{id:'candidate-1'}})]]);
  const writes=[];
  const env={LIVE_KV:{
    get:async key=>values.get(key)||null,
    put:async(key,value)=>{values.set(key,value);writes.push({key,value:JSON.parse(value)});}
  }};
  const result=await followUpCachedPrematchReview(env,{handoffRunner:async()=>({
    attempted:true,
    ok:false,
    stage:'shadow_ledger',
    blockers:['CURRENT_TEAM_NEWS_NOT_VERIFIED'],
    reviewRequested:false
  })});
  assert.equal(result.source,'cached_prematch_candidate_follow_up');
  assert.equal(result.candidatesReceived,1);
  const persisted=writes.find(write=>write.key===PRIVATE_REVIEW_STATUS_KEY)?.value;
  assert.ok(persisted);
  assert.equal(persisted.source,'cached_prematch_candidate_follow_up');
  assert.equal(persisted.candidatesReceived,1);
  assert.equal(persisted.stage,'shadow_ledger');
  assert.deepEqual(persisted.blockers,['CURRENT_TEAM_NEWS_NOT_VERIFIED']);
});
