import test from 'node:test';
import assert from 'node:assert/strict';
import { handleTelegramPickReviewWebhook, handleTelegramWebhookDiagnosticsAdmin } from '../../src/operations/private-telegram-pick-admin.js';
import { writeXPublicationLock } from '../../src/marketing/x-publish-idempotency.js';

const ADMIN_VALUE='TEST_ONLY_ADMIN_VALUE';
const BOT_VALUE='TEST_ONLY_BOT_VALUE';
const CHAT_VALUE='TEST_ONLY_CHAT_VALUE';
const FREE_VALUE='TEST_ONLY_FREE_VALUE';
const PREMIUM_VALUE='TEST_ONLY_PREMIUM_VALUE';

function kv(){
  const store=new Map();
  return {store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,String(v));},async delete(k){store.delete(k);}};
}
async function hmacFor(secret,value){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value));
  return [...new Uint8Array(signed)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12);
}
async function reviewIdFor(recordId){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(recordId));
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,16);
}
function baseEnv(LIVE_KV){return {BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE,BETPRO_TELEGRAM_FREE_CHAT_ID:FREE_VALUE,BETPRO_TELEGRAM_PREMIUM_CHAT_ID:PREMIUM_VALUE,LIVE_KV};}
function baseEnvWithX(LIVE_KV){return {...baseEnv(LIVE_KV),BETPRO_X_CONSUMER_KEY:'k',BETPRO_X_CONSUMER_SECRET:'s',BETPRO_X_ACCESS_TOKEN:'t',BETPRO_X_ACCESS_TOKEN_SECRET:'ts'};}
function baseRecord(recordId){
  const observedAt=new Date().toISOString();
  return {
    recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:'fixture-ohiggins-boca',market:'match_winner',selection:'home',odds:3,
    createdAt:observedAt,observedAt,humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
    publication:{homeTeam:'O’Higgins',awayTeam:'Boca Juniors',competition:'Copa Sudamericana',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',expectedValue:4.2,minimumAcceptableOdd:2.8,confidence:78,sportsThesis:'O’Higgins necesita remontar el global tras perder la ida por la mínima diferencia frente a Boca Juniors, que puede plantear un enfoque más conservador con la ventaja.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,votes:[],vetoes:[]},evidence:{historical:{sampleSize:5},sporting:{homeAdvantage:true},market:{bookmakers:5}},risks:['La remontada exige un planteamiento ofensivo con riesgo defensivo asociado.'],telegram:{sent:false}},
    telegram:{sent:false},auditTrail:[]
  };
}
async function setupRecord(LIVE_KV,record){
  const key=`betpro:shadow:picks:${record.recordId}`;
  await LIVE_KV.put(key,JSON.stringify(record));
  const id=await reviewIdFor(record.recordId);
  await LIVE_KV.put(`betpro:telegram:review:${id}`,JSON.stringify({key,recordId:record.recordId}));
  return {key,id};
}
async function callbackData(action,id,secret){ return `pick:${action}:${id}:${await hmacFor(secret,`${action}:${id}`)}`; }
function callbackRequest(data,chatId,messageId=555,callbackId='cbq-1'){
  return new Request('https://example.test/api/telegram/pick-review-webhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({callback_query:{id:callbackId,data,message:{chat:{id:chatId},message_id:messageId}}})});
}

test('callback_data stays well within Telegram\'s 64-byte limit', async()=>{
  const data=await callbackData('b',await reviewIdFor('fixture-ohiggins-boca:match_winner:home:2026-07-29t23:44:45-272z'),ADMIN_VALUE);
  assert.ok(Buffer.byteLength(data,'utf8')<=64,`callback_data was ${Buffer.byteLength(data,'utf8')} bytes: ${data}`);
});

test('answers the callback query even when the chat does not match the configured private chat (no more perpetual spinner)',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-chat-mismatch'),{id}=await setupRecord(LIVE_KV,record);
  const data=await callbackData('b',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,'wrong-chat-id'),baseEnv(LIVE_KV));
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.reason,'CHAT_MISMATCH');
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
  } finally { globalThis.fetch=originalFetch; }
});

test('answers the callback query even when the signature is invalid or stale',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-bad-sig'),{id}=await setupRecord(LIVE_KV,record);
  const data=`pick:b:${id}:0000deadbeef`,calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnv(LIVE_KV));
    const payload=await response.json();
    assert.equal(payload.reason,'SIGNATURE_MISMATCH');
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
  } finally { globalThis.fetch=originalFetch; }
});

test('answers the callback query even when the mapping/record no longer exists',async()=>{
  const LIVE_KV=kv(),id=await reviewIdFor('never-persisted-record');
  const data=await callbackData('f',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnv(LIVE_KV));
    const payload=await response.json();
    assert.equal(payload.reason,'MAPPING_NOT_FOUND');
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
  } finally { globalThis.fetch=originalFetch; }
});

test('Free button publishes once, answers the callback, clears the keyboard, and marks the record delivered',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-free'),{key,id}=await setupRecord(LIVE_KV,record);
  const data=await callbackData('f',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body);calls.push({url:String(url),body});if(String(url).includes('sendMessage'))return new Response(JSON.stringify({ok:true,result:{message_id:calls.length+900,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnv(LIVE_KV));
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.state,'HUMAN_APPROVED_TELEGRAM_SENT');
    assert.deepEqual(payload.fanout.results.map(r=>r.channel),['free']);
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
    assert.equal(calls.some(c=>c.url.includes('editMessageReplyMarkup')),true);
    const stored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(stored.state,'HUMAN_APPROVED_TELEGRAM_SENT');
    assert.equal(stored.telegram.publicFanout.length,1);
  } finally { globalThis.fetch=originalFetch; }
});

// 2026-09-13 (real CEO report: "en Twitter 4 veces el mismo pick subido, esto es un desastre").
// Root cause: this Telegram-button X-publish path (publishApprovedPickToX) only ever checked its
// own local idempotency key, never any other real path that could have already posted the exact
// same underlying record to X (the automatic LIVE direct-publication cron, or the CEO's separate
// manual "aprobar -> X" button). A shared, cross-path lock (x-publish-idempotency.js) now closes
// that gap -- this proves the Telegram-button path itself respects a lock another path already
// claimed for the exact same real recordId, never calling the real X API a second time.
test('Free button skips X publication when another real path already published this exact record to X',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-cross-path-x'),{key,id}=await setupRecord(LIVE_KV,record);
  await writeXPublicationLock({LIVE_KV},'r-cross-path-x',{postId:'existing-post-999',source:'live_direct_publication'});
  const data=await callbackData('f',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    if(String(url).includes('api.x.com'))throw new Error('the real X API must never be called when another path already published this record');
    const body=JSON.parse(init.body);calls.push({url:String(url),body});
    if(String(url).includes('sendMessage'))return new Response(JSON.stringify({ok:true,result:{message_id:calls.length+900,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnvWithX(LIVE_KV));
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.state,'HUMAN_APPROVED_TELEGRAM_SENT');
    assert.equal(payload.x.skipped,true);
    assert.equal(payload.x.duplicate,true);
    assert.equal(payload.x.reason,'X_ALREADY_PUBLISHED_VIA_ANOTHER_PATH');
    const stored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(stored.state,'HUMAN_APPROVED_TELEGRAM_SENT');
  } finally { globalThis.fetch=originalFetch; }
});

test('a partial fanout failure (Premium fails, Gratis succeeds) persists progress, answers with a retry hint, and leaves the record pending for retry',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-partial'),{key,id}=await setupRecord(LIVE_KV,record);
  const data=await callbackData('b',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  let premiumAttempts=0;
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);calls.push({url:String(url),body});
    if(String(url).includes('sendMessage')){
      if(body.chat_id===PREMIUM_VALUE){
        premiumAttempts+=1;
        if(premiumAttempts===1)return new Response(JSON.stringify({ok:false,description:'bot was blocked by the user'}),{status:403,headers:{'content-type':'application/json'}});
      }
      return new Response(JSON.stringify({ok:true,result:{message_id:calls.length+100,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
    }
    return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnv(LIVE_KV));
    assert.equal(response.status,424);
    const payload=await response.json();
    assert.equal(payload.ok,false);
    assert.equal(payload.partial,true);
    const freeResult=payload.fanout.results.find(r=>r.channel==='free'),premiumResult=payload.fanout.results.find(r=>r.channel==='premium');
    assert.equal(freeResult.ok,true);
    assert.equal(premiumResult.ok,false);
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
    assert.equal(calls.some(c=>c.url.includes('editMessageReplyMarkup')),false);
    const stored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(stored.state,'SHADOW_PENDING_HUMAN_REVIEW');
    assert.equal(typeof stored.telegram.approvalMessageId,'number');
    const approvalMessageIdAfterFirstAttempt=stored.telegram.approvalMessageId;
    const sendMessageCallsBeforeRetry=calls.filter(c=>c.url.includes('sendMessage')).length;
    const retryResponse=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE,556,'cbq-2'),baseEnv(LIVE_KV));
    assert.equal(retryResponse.status,200);
    const retryPayload=await retryResponse.json();
    assert.equal(retryPayload.state,'HUMAN_APPROVED_TELEGRAM_SENT');
    const retrySendMessageCalls=calls.filter(c=>c.url.includes('sendMessage')).slice(sendMessageCallsBeforeRetry);
    assert.equal(retrySendMessageCalls.length,1,'only the failed Premium destination should be retried');
    assert.equal(retrySendMessageCalls[0].body.chat_id,PREMIUM_VALUE);
    const finalStored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(finalStored.telegram.approvalMessageId,approvalMessageIdAfterFirstAttempt,'the private confirmation message must never be re-sent on retry');
    assert.deepEqual(finalStored.telegram.publicFanout.map(r=>r.channel).sort(),['free','premium']);
  } finally { globalThis.fetch=originalFetch; }
});

test('webhook diagnostics reports whether Telegram is actually delivering callbacks, without exposing secrets',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url)=>{
    assert.match(String(url),new RegExp(`bot${BOT_VALUE}/getWebhookInfo`));
    return new Response(JSON.stringify({ok:true,result:{url:'https://betpro-ai-os-dev.k8mwkbp68y.workers.dev/api/telegram/pick-review-webhook',pending_update_count:0,max_connections:40,allowed_updates:['callback_query']}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const request=new Request('https://example.test/api/admin/picks/review/webhook-diagnostics',{headers:{'x-admin-token':ADMIN_VALUE}});
    const response=await handleTelegramWebhookDiagnosticsAdmin(request,{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE});
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.ok,true);
    assert.equal(payload.tokenConfigured,true);
    assert.equal(payload.pendingUpdateCount,0);
    assert.equal(payload.url.endsWith('/api/telegram/pick-review-webhook'),true);
    assert.equal(JSON.stringify(payload).includes(BOT_VALUE),false);
  } finally { globalThis.fetch=originalFetch; }
});

test('webhook diagnostics reports the real Telegram delivery error when the registered URL is wrong',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({ok:true,result:{url:'https://stale-worker-url.example.com/api/telegram/pick-review-webhook',pending_update_count:12,last_error_date:1753872000,last_error_message:'Wrong response from the webhook: 404 Not Found'}}),{status:200,headers:{'content-type':'application/json'}});
  try{
    const request=new Request('https://example.test/api/admin/picks/review/webhook-diagnostics',{headers:{'x-admin-token':ADMIN_VALUE}});
    const response=await handleTelegramWebhookDiagnosticsAdmin(request,{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE});
    const payload=await response.json();
    assert.equal(payload.pendingUpdateCount,12);
    assert.match(payload.lastErrorMessage,/404/);
    assert.notEqual(payload.url,payload.expectedPath);
  } finally { globalThis.fetch=originalFetch; }
});

test('webhook diagnostics requires admin token and reports missing bot credentials without guessing',async()=>{
  const unauthorized=await handleTelegramWebhookDiagnosticsAdmin(new Request('https://example.test/api/admin/picks/review/webhook-diagnostics'),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE});
  assert.equal(unauthorized.status,401);
  const notConfigured=await handleTelegramWebhookDiagnosticsAdmin(new Request('https://example.test/api/admin/picks/review/webhook-diagnostics',{headers:{'x-admin-token':ADMIN_VALUE}}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE});
  assert.equal(notConfigured.status,424);
  assert.equal((await notConfigured.json()).tokenConfigured,false);
});

// 2026-09-14 (same root cause as the LIVE manual-publish retry-storm fixed earlier this session,
// real CEO report: "otra vez acaba de llegarme un pick prematch repetido al premium"): the state
// check here (record.state!=='SHADOW_PENDING_HUMAN_REVIEW') only catches a retry AFTER
// publishApproved's slow multi-network-call work has already finished and persist() has flipped
// the state -- a Telegram redelivery of the exact same tap landing WHILE that work is still in
// flight found the record still pending and ran the whole publish again independently. Claiming
// callback_query.id (unique per real tap, never reused by Telegram) as the very first KV write
// closes that race regardless of how long the fanout takes.
test('a redelivered callback_query.id (Telegram retry) is rejected before any resend, even while the record is still pending',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-retry-storm'),{key,id}=await setupRecord(LIVE_KV,record);
  const data=await callbackData('b',id,ADMIN_VALUE);
  let sendMessageCalls=0,originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);
    if(String(url).includes('sendMessage')){sendMessageCalls+=1;return new Response(JSON.stringify({ok:true,result:{message_id:sendMessageCalls+900,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});}
    return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const first=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE,555,'retry-storm-1'),baseEnv(LIVE_KV));
    assert.equal((await first.json()).state,'HUMAN_APPROVED_TELEGRAM_SENT');
    const sendMessageCallsAfterFirst=sendMessageCalls;
    // Simulate Telegram redelivering the SAME callback_query (same id) again.
    const retry=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE,555,'retry-storm-1'),baseEnv(LIVE_KV));
    const retryPayload=await retry.json();
    assert.equal(retryPayload.ok,true);
    assert.equal(retryPayload.duplicate,true);
    assert.equal(retryPayload.reason,'CALLBACK_ALREADY_CLAIMED');
    assert.equal(sendMessageCalls,sendMessageCallsAfterFirst,'the retried callback must not send any message a second time');
    const stored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(stored.telegram.publicFanout.length,2,'exactly one premium+free pair, not four sends');
  } finally { globalThis.fetch=originalFetch; }
});

test('rejecting always answers the callback and clears the keyboard, and cannot be replayed',async()=>{
  const LIVE_KV=kv(),record=baseRecord('r-reject'),{key,id}=await setupRecord(LIVE_KV,record);
  const data=await callbackData('r',id,ADMIN_VALUE),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE),baseEnv(LIVE_KV));
    assert.equal((await response.json()).state,'HUMAN_REJECTED');
    assert.equal(calls.some(c=>c.url.includes('answerCallbackQuery')),true);
    assert.equal(calls.some(c=>c.url.includes('editMessageReplyMarkup')),true);
    const replay=await handleTelegramPickReviewWebhook(callbackRequest(data,CHAT_VALUE,556,'cbq-2'),baseEnv(LIVE_KV));
    assert.equal((await replay.json()).idempotent,true);
    const stored=JSON.parse(LIVE_KV.store.get(key));
    assert.equal(stored.state,'HUMAN_REJECTED');
  } finally { globalThis.fetch=originalFetch; }
});
