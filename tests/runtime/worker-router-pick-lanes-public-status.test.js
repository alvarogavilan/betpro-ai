const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?pick-lanes-public=${sequence}`);}

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function redactedPickLanes(){return{
  ok:true,
  version:'betpro-pick-lanes-status-v14',
  at:'2026-07-22T02:00:00.000Z',
  scheduler:{status:'completed',source:'remote',selectedProvider:'the-odds-api',eventsReceived:18,opportunitiesAccepted:4,opportunitiesRejected:14,providerError:null,rejectionReasons:[{reason:'NO_VALUE',count:9}]},
  prematch:{candidates:1,reviewsRequested:1,verifiedReceipts:1,failed:0,eventsReceived:18,opportunitiesAccepted:4,opportunitiesRejected:14,blockers:[],nearestBlocker:null},
  live:{enabled:true,attempted:true,fixturesReceived:7,eventsAnalyzed:3,verifiedCandidates:1,picksReady:1,reviewsRequested:0,verifiedReceipts:0,blocked:1,blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED'],providerErrors:[],nearestBlocker:'THREE_BOOKMAKER_CONSENSUS_REQUIRED'},
  combination:{enabled:true,attempted:false,reviewRequested:false,verifiedReceipt:false,blockers:['TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED'],legCount:1,nearestBlocker:'TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED'},
  overall:{reviewRequested:1,verifiedReceipts:1,failed:0},
  safety:{readOnly:true,candidateDetailsExposed:false,telegramIdsExposed:false,oddsExposed:false,publishes:false,automaticBetting:false,payments:false,humanReviewRequired:true}
};}

function environment(pickLanes=redactedPickLanes()){
  const entries=[
    ['scheduler:state:v1',JSON.stringify({status:'completed',source:'remote',dryRun:true,finishedAt:'2026-07-22T02:00:00.000Z',metrics:{eventsReceived:18,opportunitiesAccepted:4,opportunitiesRejected:14,picksReadyForReview:1,bestPickId:'private-best-id',providerError:null}})],
    ['scheduler:metrics:last:v1',JSON.stringify({eventsReceived:18,opportunitiesAccepted:4,opportunitiesRejected:14,picksReadyForReview:1,bestPickId:'private-best-id',providerError:null})],
    ['scheduler:private-review:last:v1',JSON.stringify({attempted:true,ok:true,reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true})],
    ['scheduler:private-review:first-verified:v1',JSON.stringify({reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true,firstVerifiedAt:'2026-07-22T02:00:01.000Z'})]
  ];
  if(pickLanes)entries.push(['scheduler:pick-lanes:last:v1',JSON.stringify(pickLanes)]);
  return{LIVE_KV:new MemoryKV(entries),BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'};
}

test('public pick status includes the persisted redacted prematch LIVE and combination lanes',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  assert.equal(status.pickLanes.version,'betpro-pick-lanes-status-v14');
  assert.equal(status.pickLanes.prematch.reviewsRequested,1);
  assert.equal(status.pickLanes.live.nearestBlocker,'THREE_BOOKMAKER_CONSENSUS_REQUIRED');
  assert.equal(status.pickLanes.combination.nearestBlocker,'TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED');
  assert.equal(status.pickLanes.overall.verifiedReceipts,1);
  assert.equal(status.safety.pickLaneDetailsRedacted,true);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/fixtureId|recordId|messageId|chatId|selection|decimalOdd|private-best-id/);
});

test('public pick status remains available when no lane cycle has been persisted yet',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment(null));
  assert.equal(status.ok,true);
  assert.equal(status.pickLanes,null);
  assert.equal(status.verifiedPrivateReceiptEver,true);
  assert.equal(status.safety.telegramReceiptIdsExposed,false);
});
