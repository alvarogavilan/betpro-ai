const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?governed-status-test=${sequence}`);}

class MemoryKV{
  constructor(){this.map=new Map();this.writes=[];}
  async get(key){return this.map.get(key)??null;}
  async put(key,value,options){this.map.set(key,value);this.writes.push({key,value,options});}
}

function sensitiveCycle(){return{
  ok:false,skipped:false,prematch:[{pick:{id:'SECRET-PICK',fixture:{home:'Secret Home',away:'Secret Away'},odds:{price:9.99}},result:{messageId:987,chatId:'private-secret'}}],
  live:{enabled:true,attempted:true,scan:{liveFixturesReceived:12,eventsAnalyzed:8,verifiedCandidates:2,picksReady:1,providerErrors:[{errorType:'RATE_LIMITED',error:'bounded provider error'}]},results:[{pick:{id:'LIVE-SECRET',odds:{price:2.15}},result:{messageId:654,chatId:'live-private'}}],blocked:[{fixtureId:'fixture-secret',blockers:['VERIFIED_LIBRARY_EVIDENCE_REQUIRED','THREE_BOOKMAKER_CONSENSUS_REQUIRED']}]},
  combination:{enabled:true,attempted:true,ok:false,recordIds:['record-secret-1','record-secret-2'],blockers:['COMBINATION_REVIEW_REQUEST_FAILED'],created:{body:{combination:{combinationId:'combo-secret',combinedOdds:4.5}}}},
  metrics:{prematchCandidates:3,prematchReviewsRequested:2,liveReviewsRequested:1,liveBlocked:1,combinationReviewRequested:false}
};}

test('redacts candidate identity odds and private Telegram receipts while preserving actionable lane blockers',async()=>{
  const {redactedGovernedCycleStatus}=await loadModule();
  const status=redactedGovernedCycleStatus(sensitiveCycle());
  assert.deepEqual(status.prematch,{candidates:3,reviewsRequested:2});
  assert.equal(status.live.fixturesReceived,12);
  assert.equal(status.live.eventsAnalyzed,8);
  assert.equal(status.live.verifiedCandidates,2);
  assert.equal(status.live.picksReady,1);
  assert.equal(status.live.reviewsRequested,1);
  assert.equal(status.live.blocked,1);
  assert.deepEqual(status.live.blockers,['VERIFIED_LIBRARY_EVIDENCE_REQUIRED','THREE_BOOKMAKER_CONSENSUS_REQUIRED']);
  assert.deepEqual(status.combination.blockers,['COMBINATION_REVIEW_REQUEST_FAILED']);
  const serialized=JSON.stringify(status);
  for(const secret of ['SECRET-PICK','LIVE-SECRET','Secret Home','Secret Away','fixture-secret','record-secret-1','combo-secret','9.99','2.15','4.5','987','654','private-secret','live-private'])assert.equal(serialized.includes(secret),false,`redacted status exposed ${secret}`);
  assert.equal(status.safety.candidateIdentityExposed,false);
  assert.equal(status.safety.oddsExposed,false);
  assert.equal(status.safety.telegramReceiptIdsExposed,false);
});

test('persists only the redacted governed-cycle status under the bounded operational key',async()=>{
  const {GOVERNED_CYCLE_STATUS_KEY,persistGovernedCycleStatus,readGovernedCycleStatus}=await loadModule();
  const LIVE_KV=new MemoryKV();
  await persistGovernedCycleStatus({LIVE_KV},sensitiveCycle());
  assert.equal(LIVE_KV.writes.length,1);
  assert.equal(LIVE_KV.writes[0].key,GOVERNED_CYCLE_STATUS_KEY);
  assert.equal(LIVE_KV.writes[0].options.expirationTtl,60*60*24*30);
  const stored=await readGovernedCycleStatus({LIVE_KV});
  assert.equal(stored.live.blockers.includes('VERIFIED_LIBRARY_EVIDENCE_REQUIRED'),true);
  assert.equal(JSON.stringify(stored).includes('SECRET-PICK'),false);
  assert.equal(JSON.stringify(stored).includes('record-secret-1'),false);
});
