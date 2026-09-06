const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?merged-telegram=${sequence}`);}
function memoryStore(){const map=new Map();return{async get(key){return map.get(key)||null;},async put(key,value){map.set(key,value);},map};}

function liveCycle(){return{
  schedulerResult:{ok:true,skipped:true,liveOnly:true,reason:'adaptive_cadence',metrics:{eventsReceived:0}},
  feedResult:{},
  governedCycle:{
    live:{enabled:true,attempted:true,scan:{liveFixturesReceived:8,eventsAnalyzed:8,verifiedCandidates:0,picksReady:0,providerErrors:[]},results:[],blocked:[{blockers:['LIVE_MARKET_QUOTES_REQUIRED']}]},
    prematch:[],combination:{enabled:true,attempted:false,blockers:[]},metrics:{liveReviewsRequested:0,liveBlocked:1}
  }
};}
function prematchCycle(){return{
  schedulerResult:{ok:true,skipped:false,metrics:{eventsReceived:7,opportunitiesAccepted:0,opportunitiesRejected:52}},
  feedResult:{eventsReceived:7,opportunitiesAccepted:0,opportunitiesRejected:52,rejectionReasons:{insufficient_bookmakers:52}},
  governedCycle:{live:{enabled:false,attempted:false,scan:{},results:[],blocked:[]},prematch:[],combination:{enabled:false,attempted:false,blockers:[]},metrics:{} }
};}

// This test protects lane persistence. The PREMATCH cycle contains no review-ready candidate,
// therefore reportPickLaneOperationalCycle deliberately suppresses routine status delivery with
// PREMATCH_NO_HUMAN_REVIEW_ACTION while keeping the prior real LIVE lane intact.
test('PREMATCH notification preserves the last real LIVE lane instead of reporting LIVE_LANE_DISABLED',async()=>{
  const mod=await loadModule(),kv=memoryStore();
  const env={LIVE_KV:kv,TELEGRAM_BOT_TOKEN:'token',TELEGRAM_CHAT_ID:'-100123'};
  const sent=[];
  const fetchImpl=async(_url,options)=>{sent.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:sent.length,chat:{id:'-100123'}}})};};

  await mod.reportPickLaneOperationalCycle(env,liveCycle(),{fetchImpl});
  const result=await mod.reportPickLaneOperationalCycle(env,prematchCycle(),{fetchImpl});

  assert.equal(result.status.live.attempted,true);
  assert.equal(result.status.live.fixturesReceived,8);
  assert.notEqual(result.status.live.nearestBlocker,'LIVE_LANE_DISABLED');
  assert.equal(result.notification.notified,false);
  assert.equal(result.notification.skipped,'PREMATCH_NO_HUMAN_REVIEW_ACTION');
  assert.equal(sent.length,0);
});
