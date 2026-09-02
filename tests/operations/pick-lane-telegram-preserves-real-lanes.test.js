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

// 2026-08-30 (#1254, "CEO-only LIVE candidate feedback without status spam"): operational status
// Telegram notifications are now permanently suppressed (notifyPickLaneOperationalStatus always
// returns notified:false/skipped:CEO_STATUS_TELEGRAM_DISABLED) -- confirmed current by the still-
// passing tests/ceo-live-feedback-1254.test.js. fetchImpl is therefore never called; the real
// behavior this test protects (the merged status computation preserving the last real LIVE lane
// instead of reporting LIVE_LANE_DISABLED) is unaffected and still asserted below via `status`.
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
  assert.equal(result.notification.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
  assert.equal(sent.length,0);
});
