import test from 'node:test';
import assert from 'node:assert/strict';
import { settlementOperationalStatus } from '../../src/operations/settlement-operational-status.js';

function kv(values){
 const rows=new Map(Object.entries(values));
 return{async get(key){return rows.get(key)||null;},async list({prefix}){return{keys:[...rows.keys()].filter(key=>key.startsWith(prefix)).map(name=>({name})),list_complete:true};}};
}
test('settlement status proves original and linked result receipts independently',async()=>{
 const record={recordId:'p1',state:'SETTLED',odds:1.80,xPostId:'100',telegram:{deliveries:[{ok:true,channel:'premium',messageId:20}],notificationStatus:'NOTIFICATION_RECEIPT_VERIFIED'},settlement:{settled:true,outcome:'WON',capturedOdds:1.80,historicalLearning:{archived:true,fixtureId:'10'},publication:{telegram:{completed:true},x:{completed:false}}}};
 const env={LIVE_KV:kv({'betpro:shadow:picks:p1':JSON.stringify(record),'betpro:settlement:last-run:v1':JSON.stringify({attempted:1,settled:1,blockers:{}})})};
 const status=await settlementOperationalStatus(env);
 assert.equal(status.model,'betpro-settlement-operational-status-v3');
 assert.equal(status.shadow.states.SETTLED,1);
 assert.equal(status.shadow.notificationReceiptVerified,1);
 assert.equal(status.shadow.originalTelegramReceipts,1);
 assert.equal(status.shadow.originalXReceipts,1);
 assert.equal(status.shadow.telegramResultsCompleted,1);
 assert.equal(status.shadow.xResultsCompleted,0);
 assert.equal(status.shadow.historicalLearningArchived,1);
 assert.equal(status.shadow.historicalLearningPending,0);
 assert.equal(status.shadow.pendingResultPublication,1);
 assert.equal(status.shadow.unitStakePerformance.outcomes.WON,1);
 assert.equal(status.shadow.unitStakePerformance.netProfitEuros,0.8);
 assert.equal(status.shadow.unitStakePerformance.finalReturnPerEuroStaked,1.8);
 assert.equal(status.automaticSettlement.lastRun.attempted,1);
});

test('settlement status exposes pending Shadow records and failed Telegram delivery',async()=>{
 const pending={recordId:'p2',state:'SHADOW_PENDING_HUMAN_REVIEW',telegram:{notificationStatus:'NOTIFICATION_FAILED',lastNotificationError:'TELEGRAM_SEND_FAILED'}};
 const env={LIVE_KV:kv({'betpro:shadow:picks:p2':JSON.stringify(pending)})};
 const status=await settlementOperationalStatus(env);
 assert.equal(status.shadow.pendingHumanReview,1);
 assert.equal(status.shadow.notificationFailed,1);
 assert.equal(status.shadow.states.SHADOW_PENDING_HUMAN_REVIEW,1);
 assert.equal(status.shadow.notificationStates.NOTIFICATION_FAILED,1);
 assert.equal(status.shadow.notificationFailureCodes.TELEGRAM_SEND_FAILED,1);
});

test('settlement status makes missing historical learning visible',async()=>{
 const record={recordId:'p3',state:'SETTLED',settlement:{settled:true,historicalLearning:{archived:false,blocker:'OFFICIAL_FIXTURE_ARCHIVE_FAILED'},publication:{telegram:{completed:true},x:{completed:true}}}};
 const env={LIVE_KV:kv({'betpro:shadow:picks:p3':JSON.stringify(record)})};
 const status=await settlementOperationalStatus(env);
 assert.equal(status.shadow.historicalLearningArchived,0);
 assert.equal(status.shadow.historicalLearningPending,1);
 assert.equal(status.shadow.pendingResultPublication,0);
});


test('settlement status distinguishes expired undelivered LIVE reviews without publishing them',async()=>{
 const pending={recordId:'p4',state:'SHADOW_PENDING_HUMAN_REVIEW',observedAt:'2026-09-01T00:00:00.000Z',publication:{live:true,status:'live'},telegram:{notificationStatus:'NOT_ATTEMPTED'}};
 const env={LIVE_KV:kv({'betpro:shadow:picks:p4':JSON.stringify(pending)})};
 const status=await settlementOperationalStatus(env);
 assert.equal(status.shadow.pendingHumanReview,1);
 assert.equal(status.shadow.freshPendingHumanReview,0);
 assert.equal(status.shadow.expiredPendingHumanReview,1);
 assert.equal(status.shadow.expiredUndelivered,1);
 assert.equal(status.shadow.expiredDeliveredUnreviewed,0);
 assert.equal(status.safety.externalEffectsExecuted,false);
});
