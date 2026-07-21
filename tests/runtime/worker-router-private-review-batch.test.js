const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?private-review-batch=${sequence}`);}
class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function pick(id,eventId=id){return{id,eventId,market:{name:'match_winner',selection:'home'},odds:{referenceBookmakerOddTimestamp:'2026-07-21T10:00:00.000Z'}};}

test('cron candidates use the fresh full pipeline result, deduplicate and respect the bounded cycle limit',async()=>{
  const {cronPickCandidates,FEED_RESULT_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV();
  await LIVE_KV.put(FEED_RESULT_CACHE_KEY,JSON.stringify({picks:[pick('a'),pick('a'),pick('b'),pick('c')]}));
  const candidates=await cronPickCandidates({LIVE_KV,BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'2'},{skipped:false,bestPick:pick('fallback')});
  assert.deepEqual(candidates.map(item=>item.id),['a','b']);
});

test('skipped cron cycles never replay candidates from the previous cache',async()=>{
  const {cronPickCandidates,FEED_RESULT_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV();
  await LIVE_KV.put(FEED_RESULT_CACHE_KEY,JSON.stringify({picks:[pick('old')]}));
  const candidates=await cronPickCandidates({LIVE_KV},{skipped:true,bestPick:pick('old')});
  assert.deepEqual(candidates,[]);
});

test('completed cron requests private review for every governed pick sequentially and reports real receipts',async()=>{
  const {runFeedCronWithPrivateReview,FEED_RESULT_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const calls=[];
  const env={LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'};
  const orchestrator=async()=>{
    await LIVE_KV.put(FEED_RESULT_CACHE_KEY,JSON.stringify({picks:[pick('first'),pick('second')]}));
    return{ok:true,skipped:false,bestPick:pick('first')};
  };
  const handoffRunner=async({bestPick})=>{
    calls.push(bestPick.id);
    return{ok:true,attempted:true,persisted:true,reviewRequested:true,messageId:calls.length,chatId:'private-chat'};
  };
  const result=await runFeedCronWithPrivateReview(orchestrator,env,{cron:'*/15 * * * *'},handoffRunner);
  assert.deepEqual(calls,['first','second']);
  assert.equal(result.privateReviewHandoffs.length,2);
  assert.equal(result.privateReviewSummary.candidatesReceived,2);
  assert.equal(result.privateReviewSummary.reviewRequested,2);
  assert.equal(result.privateReviewSummary.verifiedReceipts,2);
  assert.equal(result.privateReviewSummary.failed,0);
});

test('empty completed cron preserves the no-pick status without external review effects',async()=>{
  const {runFeedCronWithPrivateReview,FEED_RESULT_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV();
  await LIVE_KV.put(FEED_RESULT_CACHE_KEY,JSON.stringify({picks:[]}));
  const calls=[];
  const result=await runFeedCronWithPrivateReview(async()=>({ok:true,skipped:false,bestPick:null}),{LIVE_KV},{},async({bestPick})=>{calls.push(bestPick);return{ok:true,attempted:false,skipped:'no_best_pick'};});
  assert.deepEqual(calls,[null]);
  assert.equal(result.privateReviewSummary.candidatesReceived,0);
  assert.equal(result.privateReviewSummary.attempted,0);
  assert.equal(result.privateReviewSummary.reviewRequested,0);
});