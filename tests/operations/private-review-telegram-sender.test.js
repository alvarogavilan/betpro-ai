const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/private-review-telegram-sender.js?private=${sequence}`);}

test('complete private review destination takes precedence over technical alerts',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({BETPRO_TELEGRAM_BOT_TOKEN:'private-token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'private-chat',BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'});
  assert.equal(credentials.token,'private-token');
  assert.equal(credentials.chatId,'private-chat');
  assert.equal(credentials.privateDestination,true);
});

test('orphan credentials are never mixed across credential families',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'orphan-token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'unpaired-chat',BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'});
  assert.equal(credentials.token,'');
  assert.equal(credentials.chatId,'');
  assert.equal(credentials.privateDestination,false);
});

test('recognizes the BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN/CHAT_ID naming as a valid private destination',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN:'named-token',BETPRO_PRIVATE_TELEGRAM_CHAT_ID:'named-chat'});
  assert.equal(credentials.token,'named-token');
  assert.equal(credentials.chatId,'named-chat');
  assert.equal(credentials.privateDestination,true);
  assert.equal(credentials.tokenSource,'BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN');
  assert.equal(credentials.chatIdSource,'BETPRO_PRIVATE_TELEGRAM_CHAT_ID');
});

test('a failed stale private pair retries another complete private pair',async()=>{
  const {sendPendingReviewTelegram}=await loadModule(),calls=[];
  const env={BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'stale-token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'stale-chat',BETPRO_TELEGRAM_BOT_TOKEN:'working-token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'working-chat',BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'};
  const result=await sendPendingReviewTelegram(env,{recordId:'record-1'},'key-1',{sendCanonicalPendingReview:async adapted=>{calls.push({token:adapted.BETPRO_ALERT_BOT_TOKEN,chat:adapted.BETPRO_ALERT_CHAT_ID});if(calls.length===1)return{ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:401};return{ok:true,messageId:44,chatId:'working-chat',fingerprint:'fp-1'};},reconcilePrivateReviewReceipt:async(_runtime,value)=>value});
  assert.deepEqual(calls,[{token:'stale-token',chat:'stale-chat'},{token:'working-token',chat:'working-chat'}]);
  assert.equal(result.ok,true);
  assert.equal(result.privateDestination,true);
  assert.equal(result.credentialSources.chatId,'BETPRO_TELEGRAM_PRIVATE_CHAT_ID');
});

test('technical alert credentials alone are rejected for a pick review',async()=>{
  const {privateReviewTelegramCredentials,sendPendingReviewTelegram}=await loadModule();
  const env={BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'};
  assert.equal(privateReviewTelegramCredentials(env).token,'');
  const result=await sendPendingReviewTelegram(env,{recordId:'record-1'},'key-1');
  assert.equal(result.ok,false);
  assert.equal(result.error,'PRIVATE_REVIEW_DESTINATION_REQUIRED');
});

test('alert credentials remain visible only through explicit diagnostic fallback',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'},{allowAlertFallback:true});
  assert.equal(credentials.token,'alert-token');
  assert.equal(credentials.privateDestination,false);
});

test('production handoff imports the private destination resolver',()=>{
  const source=fs.readFileSync('src/orchestration/pick-review-handoff.js','utf8');
  assert.match(source,/private-review-telegram-sender\.js/);
});
