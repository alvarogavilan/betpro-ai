import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPickLaneOperationalStatus,
  buildPickLaneOperationalTelegramMessage,
  notifyPickLaneOperationalStatus,
  collectPickLaneOperationalStatus,
  reportPickLaneOperationalCycle,
  PICK_LANE_STATUS_KEY,
} from '../../src/operations/pick-lane-operational-status.js';

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function governed(){return{
  prematch:[
    {result:{ok:true,reviewRequested:true,messageId:11,chatId:'private'}},
    {result:{ok:false,reviewRequested:false,blockers:['MARKET_EVIDENCE_REQUIRED']}}
  ],
  live:{
    enabled:true,
    attempted:true,
    scan:{liveFixturesReceived:12,eventsAnalyzed:4,verifiedCandidates:1,picksReady:1,providerErrors:[],liveHistoricalCoverage:{eligibleCandidates:1,attached:1,available:1,canonicalPickEvidenceReady:1,exactIdentityHits:1,identityRejectedRows:0,identityStrategy:'API_FOOTBALL_CANONICAL_TEAM_IDS',hotPathProviderCalls:0,blockers:[]}},
    results:[{result:{ok:true,reviewRequested:true,messageId:12,chatId:'private'}}],
    blocked:[{blockers:['POSITIVE_EXPECTED_VALUE_REQUIRED']}]
  },
  combination:{
    enabled:true,
    attempted:true,
    recordIds:['one','two'],
    review:{body:{ok:true,combination:{state:'COMBINATION_PENDING_HUMAN_REVIEW',review:{requested:true,messageId:13,chatId:'private'}}}},
    blockers:[]
  },
  metrics:{prematchCandidates:2,prematchReviewsRequested:1,liveReviewsRequested:1,liveBlocked:1}
};}

function feed(){return{
  source:'remote',
  selectedProvider:'api-football',
  eventsReceived:9,
  opportunitiesAccepted:27,
  opportunitiesRejected:3,
  rejectionReasons:{stale_quote:2,market_incomplete:1},
  blockers:['COMMITTEE_REJECTED'],
  metrics:{providerError:null},
  picks:[{id:'private-one'},{id:'private-two'}]
};}

function privateTelegramEnv(kv){
  return{LIVE_KV:kv,BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN:'token',BETPRO_PRIVATE_TELEGRAM_CHAT_ID:'chat'};
}

test('builds exact redacted telemetry from the same governed cycle',()=>{
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:false,metrics:{eventsReceived:9,opportunitiesAccepted:27,opportunitiesRejected:3,providerError:null}},
    feedResult:feed(),
    governedCycle:governed(),
    privateReviewSummary:{failed:1},
    nowMs:Date.parse('2026-07-21T12:00:00Z')
  });
  assert.equal(status.scheduler.source,'remote');
  assert.equal(status.scheduler.selectedProvider,'api-football');
  assert.equal(status.scheduler.eventsReceived,9);
  assert.equal(status.prematch.candidates,2);
  assert.equal(status.prematch.verifiedReceipts,1);
  assert.equal(status.prematch.attempted,true,'THE_ODDS_API/pick-status-observability.js reads this to report attempted:true');
  assert.equal(status.live.attempted,true);
  assert.equal(status.live.verifiedReceipts,1);
  assert.equal(status.live.historicalEvidenceComplete,1);
  assert.equal(status.live.warehouseIdentityExact,1);
  assert.equal(status.live.warehouseIdentityRejectedRows,0);
  assert.equal(status.live.warehouseHotPathProviderCalls,0);
  assert.equal(status.combination.reviewRequested,true);
  assert.equal(status.combination.verifiedReceipt,true);
  assert.equal(status.overall.verifiedReceipts,3);
  assert.equal(status.safety.candidateDetailsExposed,false);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/messageId|chatId|fixtureId|recordId|private-one|private-two|selection|decimalOdd/);
});

test('adaptive cadence never reuses stale prematch counts and still reports LIVE',()=>{
  const cycle=governed();
  cycle.prematch=[];
  cycle.metrics.prematchCandidates=0;
  cycle.metrics.prematchReviewsRequested=0;
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:true,reason:'adaptive_cadence',metrics:{}},
    feedResult:feed(),
    governedCycle:cycle,
    privateReviewSummary:{failed:0}
  });
  assert.equal(status.scheduler.status,'skipped');
  assert.equal(status.scheduler.eventsReceived,0);
  assert.equal(status.prematch.candidates,0);
  assert.equal(status.prematch.nearestBlocker,'adaptive_cadence');
  assert.equal(status.live.attempted,true);
  assert.equal(status.live.fixturesReceived,12);
});

test('LIVE-only provider isolation is reported distinctly from a plain adaptive-cadence skip',()=>{
  const cycle=governed();
  cycle.prematch=[];
  cycle.metrics.prematchCandidates=0;
  cycle.metrics.prematchReviewsRequested=0;
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:true,reason:'adaptive_cadence',liveOnly:true,source:'live_provider_isolation',metrics:{}},
    feedResult:feed(),
    governedCycle:cycle,
    privateReviewSummary:{failed:0}
  });
  assert.equal(status.prematch.nearestBlocker,'PREMATCH_DISABLED_LIVE_ONLY_ISOLATION');
  assert.notEqual(status.prematch.nearestBlocker,'adaptive_cadence');
  assert.equal(status.prematch.attempted,false,'a skipped scheduler result must never claim PREMATCH was attempted');
  assert.equal(status.live.attempted,true);
  assert.equal(status.live.fixturesReceived,12);
});

test('a real PREMATCH cycle is never overwritten by a later LIVE-only tick, and each lane keeps its own real-run timestamp',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const prematchCycle=governed();
  const prematchResult=await reportPickLaneOperationalCycle(env,{
    schedulerResult:{ok:true,skipped:false,metrics:{eventsReceived:9,opportunitiesAccepted:27,opportunitiesRejected:3,providerError:null}},
    feedResult:feed(),
    governedCycle:prematchCycle,
    privateReviewSummary:{failed:0}
  },{fetchImpl:async()=>({ok:true,status:200,json:async()=>({ok:true,result:{message_id:1,chat:{id:'chat'}}})})});
  assert.equal(prematchResult.status.prematch.attempted,true);
  assert.equal(prematchResult.status.prematch.candidates,2);

  const liveOnlyCycle=governed();
  liveOnlyCycle.prematch=[];
  liveOnlyCycle.metrics.prematchCandidates=0;
  liveOnlyCycle.metrics.prematchReviewsRequested=0;
  const liveOnlyResult=await reportPickLaneOperationalCycle(env,{
    schedulerResult:{ok:true,skipped:true,reason:'adaptive_cadence',liveOnly:true,source:'live_provider_isolation',metrics:{}},
    feedResult:feed(),
    governedCycle:liveOnlyCycle,
    privateReviewSummary:{failed:0}
  },{fetchImpl:async()=>({ok:true,status:200,json:async()=>({ok:true,result:{message_id:2,chat:{id:'chat'}}})})});
  // reportPickLaneOperationalCycle notifies/returns the merged persisted view (see "Notify Telegram
  // from merged persisted lane status"), so this tick's own return value already reflects the
  // rolled-forward PREMATCH section from the real earlier tick, not a same-tick-only build.
  assert.equal(liveOnlyResult.status.prematch.attempted,true,'the rolled-forward PREMATCH section still reflects the last real attempt, not this LIVE-only tick');

  const persisted=JSON.parse(await kv.get(PICK_LANE_STATUS_KEY));
  assert.equal(persisted.prematch.candidates,2,'the real PREMATCH result from the earlier tick must survive the LIVE-only tick');
  assert.notEqual(persisted.prematch.nearestBlocker,'PREMATCH_DISABLED_LIVE_ONLY_ISOLATION','the persisted PREMATCH section must not be replaced by the LIVE tick skip label');
  assert.equal(persisted.lastRealPrematchRunAt,prematchResult.status.at,'PREMATCH keeps its own real-run timestamp, unaffected by the later LIVE tick');
  assert.equal(persisted.lastRealLiveRunAt,liveOnlyResult.status.at,'LIVE gets its own real-run timestamp from the tick that actually attempted it');
});

test('message exposes the exact stage counts without private identifiers',()=>{
  const status=buildPickLaneOperationalStatus({schedulerResult:{ok:true},feedResult:feed(),governedCycle:governed(),privateReviewSummary:{failed:1}});
  const message=buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/ESTADO EXACTO DE PICKS|PICK ENTREGADO/);
  assert.match(message,/remote\/api-football/);
  assert.match(message,/eventos 9/);
  assert.match(message,/LIVE: ejecutado sí/);
  assert.match(message,/Combinada:/);
  assert.doesNotMatch(message,/private|messageId|chatId|private-one|private-two/);
});

// 2026-08-30 (#1254, CEO-only LIVE candidate feedback without status spam): operational status
// Telegram notifications are now permanently suppressed regardless of input -- confirmed current
// by the still-passing tests/ceo-live-feedback-1254.test.js ("operational status Telegram is
// permanently suppressed while status persistence remains callable"). These two subtests
// previously locked in the pre-#1254 send/idempotency behavior.
test('telegram notification is idempotent by exact operational signature',async()=>{
  const kv=new MemoryKV(),calls=[];
  const env=privateTelegramEnv(kv);
  const status=buildPickLaneOperationalStatus({schedulerResult:{ok:true},feedResult:feed(),governedCycle:governed(),privateReviewSummary:{failed:1}});
  const fetchImpl=async(_url,options)=>{calls.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:99,chat:{id:'chat'}}})};};
  const first=await notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  const second=await notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  assert.equal(first.notified,false);
  assert.equal(first.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
  assert.equal(first.privateDestination,true);
  assert.equal(second.idempotent,true);
  assert.equal(calls.length,0);
});

test('authoritative reporter persists and notifies the exact sports cycle',async()=>{
  const kv=new MemoryKV(),calls=[];
  const env=privateTelegramEnv(kv);
  const fetchImpl=async(_url,options)=>{calls.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:100,chat:{id:'chat'}}})};};
  const result=await reportPickLaneOperationalCycle(env,{schedulerResult:{ok:true},feedResult:feed(),governedCycle:governed(),privateReviewSummary:{failed:1}},{fetchImpl});
  assert.equal(result.persistence.persisted,true);
  assert.equal(result.notification.notified,false);
  assert.equal(result.notification.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
  assert.equal(result.notification.privateDestination,true);
  assert.equal(result.notification.messageReceiptPresent,false);
  assert.ok(await kv.get(PICK_LANE_STATUS_KEY));
  assert.equal(calls.length,0);
});

test('fallback collection remains redacted and recognizes persisted combination receipt',async()=>{
  const combinationKey='betpro:shadow:combinations:combo-1';
  const kv=new MemoryKV([
    ['scheduler:state:v1',JSON.stringify({source:'remote',status:'completed',metrics:{picksReadyForReview:2,eventsReceived:9,opportunitiesAccepted:27,opportunitiesRejected:3,providerError:null}})],
    ['scheduler:private-review:last:v1',JSON.stringify({attempted:true,ok:false,stage:'live_review_cycle',reviewRequested:false,messageReceiptPresent:false,chatReceiptPresent:false,blockers:['POSITIVE_EXPECTED_VALUE_REQUIRED']})],
    ['scheduler:private-review:first-verified:v1',JSON.stringify({reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true})],
    ['feed:ingestion:last-preview:v1',JSON.stringify(feed())],
    ['betpro:shadow:combinations:latest',JSON.stringify({key:combinationKey})],
    [combinationKey,JSON.stringify({state:'COMBINATION_PENDING_HUMAN_REVIEW',legCount:2,review:{requested:true,messageId:77,chatId:'private'}})]
  ]);
  const status=await collectPickLaneOperationalStatus({LIVE_KV:kv,BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'true'},{nowMs:Date.parse('2026-07-21T12:05:00Z')});
  assert.equal(status.prematch.candidates,2);
  assert.equal(status.live.attempted,true);
  assert.deepEqual(status.live.blockers,['POSITIVE_EXPECTED_VALUE_REQUIRED']);
  assert.equal(status.combination.reviewRequested,true);
  assert.equal(status.combination.verifiedReceipt,true);
  assert.equal(status.proof.verifiedPrivateReceiptEver,true);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/private-one|private-two|combo-1|messageId|chatId/);
});
