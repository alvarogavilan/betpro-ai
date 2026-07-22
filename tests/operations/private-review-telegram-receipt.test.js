const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadSender(){sequence+=1;return import(`../../src/operations/private-review-telegram-sender.js?receipt=${sequence}`);}
async function loadPolicy(){sequence+=1;return import(`../../src/operations/private-review-delivery-policy.js?receipt=${sequence}`);}

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
  async delete(key){this.map.delete(key);}
}

test('confirms a real Telegram receipt and recovers it on a duplicate response',async()=>{
  const LIVE_KV=new MemoryKV(),env={LIVE_KV};
  const {reconcilePrivateReviewReceipt}=await loadSender();
  const {privateReviewNotificationKeyFromFingerprint}=await loadPolicy();
  const fingerprint='fixture:market:selection:none:2.100:live';
  const key=privateReviewNotificationKeyFromFingerprint(fingerprint);
  await LIVE_KV.put(key,JSON.stringify({status:'RESERVED',recordId:'record-1',reservationId:'lease-1',reservedAt:'2026-07-22T08:00:00.000Z',leaseUntil:'2026-07-22T08:03:00.000Z',deliveryConfirmed:false}));

  const confirmed=await reconcilePrivateReviewReceipt(env,{ok:true,fingerprint,messageId:41,chatId:'42',reviewId:'review-1'});
  assert.equal(confirmed.receiptConfirmation,true);
  const stored=JSON.parse(await LIVE_KV.get(key));
  assert.equal(stored.deliveryConfirmed,true);
  assert.equal(stored.messageId,41);
  assert.equal(stored.chatId,'42');

  const recovered=await reconcilePrivateReviewReceipt(env,{ok:true,duplicate:true,fingerprint,reason:'REVIEW_OPPORTUNITY_ALREADY_NOTIFIED'});
  assert.equal(recovered.deliveryConfirmed,true);
  assert.equal(recovered.messageId,41);
  assert.equal(recovered.chatId,'42');
});