import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPickLaneOperationalStatus,
  buildPickLaneOperationalTelegramMessage,
  notifyPickLaneOperationalStatus,
  collectPickLaneOperationalStatus,
  PICK_LANE_STATUS_KEY,
  PICK_LANE_TELEGRAM_STATUS_KEY,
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
  live:{enabled:true,attempted:true,scan:{liveFixturesReceived:12,eventsAnalyzed:4,verifiedCandidates:1,picksReady:1,providerErrors:[]},results:[{result:{ok:true,reviewRequested:true,messageId:12,chatId:'private'}}],blocked:[{blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED']}]},
  combination:{enabled:true,attempted:true,recordIds:['one','two'],review:{body:{ok:true,combination:{review:{requested:true,messageId:13,chatId:'private'}}}},blockers:[]},
  metrics:{prematchCandidates:2,prematchReviewsRequested:1,liveReviewsRequested:1,liveBlocked:1}
};}

test('builds redacted lane telemetry with receipts and blockers',()=>{
  const status=buildPickLaneOperationalStatus({schedulerResult:{source:'remote',status:'completed',metrics:{providerError:null}},governedCycle:governed(),privateReviewSummary:{reviewRequested:2,verifiedReceipts:2,failed:1},nowMs:Date.parse('2026-07-21T12:00:00Z')});
  assert.equal(status.prematch.candidates,2);
  assert.equal(status.prematch.verifiedReceipts,1);
  assert.equal(status.live.verifiedReceipts,1);
  assert.equal(status.live.blockers[0],'THREE_BOOKMAKER_CONSENSUS_REQUIRED');
  assert.equal(status.combination.legCount,2);
  assert.equal(status.combination.verifiedReceipt,true);
  assert.equal(status.safety.candidateDetailsExposed,false);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/messageId|chatId|fixtureId|recordId|private-event|selection|decimalOdd/);
});

test('message states each lane without exposing private identifiers',()=>{
  const status=buildPickLaneOperationalStatus({schedulerResult:{source:'remote'},governedCycle:governed(),privateReviewSummary:{reviewRequested:2,verifiedReceipts:2,failed:1}});
  const message=buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/Prematch:/);
  assert.match(message,/LIVE:/);
  assert.match(message,/Combinada:/);
  assert.doesNotMatch(message,/private|messageId|chatId/);
});

test('telegram notification is idempotent by safe operational signature',async()=>{
  const kv=new MemoryKV(),calls=[];
  const env={LIVE_KV:kv,BETPRO_ALERT_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'chat'};
  const status=buildPickLaneOperationalStatus({schedulerResult:{source:'remote'},governedCycle:governed(),privateReviewSummary:{reviewRequested:2,verifiedReceipts:2,failed:1}});
  const fetchImpl=async(_url,options)=>{calls.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:99,chat:{id:'chat'}}})};};
  const first=await notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  const second=await notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  assert.equal(first.notified,true);
  assert.equal(second.idempotent,true);
  assert.equal(calls.length,1);
  assert.ok(await kv.get(PICK_LANE_TELEGRAM_STATUS_KEY));
  assert.equal(await kv.get(PICK_LANE_STATUS_KEY),null);
});

test('collects the last production cycle without exposing stored candidate data',async()=>{
  const combinationKey='betpro:shadow:combinations:combo-1';
  const kv=new MemoryKV([
    ['scheduler:state:v1',JSON.stringify({source:'remote',status:'completed',metrics:{picksReadyForReview:2,providerError:'API_FOOTBALL_RATE_LIMITED'}})],
    ['scheduler:private-review:last:v1',JSON.stringify({attempted:true,ok:false,stage:'live_review_cycle',reviewRequested:false,messageReceiptPresent:false,chatReceiptPresent:false,blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED']})],
    ['scheduler:private-review:first-verified:v1',JSON.stringify({reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true})],
    ['feed:ingestion:last-preview:v1',JSON.stringify({picks:[{id:'private-one'},{id:'private-two'}]})],
    ['betpro:shadow:combinations:latest',JSON.stringify({key:combinationKey})],
    [combinationKey,JSON.stringify({state:'COMBINATION_PENDING_HUMAN_REVIEW',legCount:2,review:{requested:true,messageId:77,chatId:'private'}})]
  ]);
  const status=await collectPickLaneOperationalStatus({LIVE_KV:kv,BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'true'},{nowMs:Date.parse('2026-07-21T12:05:00Z')});
  assert.equal(status.prematch.candidates,2);
  assert.equal(status.live.attempted,true);
  assert.deepEqual(status.live.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);
  assert.equal(status.combination.reviewRequested,true);
  assert.equal(status.combination.verifiedReceipt,true);
  assert.equal(status.proof.verifiedPrivateReceiptEver,true);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/private-one|private-two|combo-1/);
});