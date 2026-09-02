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

function telegramResponse(status,body){
  return{ok:status>=200&&status<300,status,async json(){return body;}};
}

test('sendPrivateReviewTestMessage sends a clearly-labeled TEST message and reports a real receipt without ever touching Shadow Ledger or LIVE_KV',async()=>{
  const {sendPrivateReviewTestMessage}=await loadModule();
  const env={BETPRO_TELEGRAM_BOT_TOKEN:'working-token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'working-chat'};
  const calls=[];
  const fetchImpl=async(url,init)=>{
    calls.push({url,body:JSON.parse(init.body)});
    return telegramResponse(200,{ok:true,result:{message_id:777,chat:{id:'working-chat'}}});
  };
  const result=await sendPrivateReviewTestMessage(env,fetchImpl);
  assert.equal(result.ok,true);
  assert.equal(result.messageId,777);
  assert.equal(result.chatIdMatch,true);
  assert.equal(result.tokenSource,'BETPRO_TELEGRAM_BOT_TOKEN');
  assert.equal(calls.length,1);
  assert.match(calls[0].body.text,/PRUEBA DE TRANSPORTE/);
  assert.match(calls[0].body.text,/NO es un pick real/);
  // no LIVE_KV was ever provided in env, and the function never referenced env.LIVE_KV --
  // if it had, this call would have thrown instead of succeeding.
});

test('sendPrivateReviewTestMessage surfaces Telegram\'s real error_code and description on failure, trying every configured pair', async () => {
  const {sendPrivateReviewTestMessage}=await loadModule();
  const env={BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'stale-token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'stale-chat',BETPRO_TELEGRAM_BOT_TOKEN:'other-token',BETPRO_TELEGRAM_CHAT_ID:'other-chat'};
  const fetchImpl=async()=>telegramResponse(400,{ok:false,error_code:400,description:'Bad Request: chat not found'});
  const result=await sendPrivateReviewTestMessage(env,fetchImpl);
  assert.equal(result.ok,false);
  assert.equal(result.error,'ALL_CREDENTIAL_PAIRS_FAILED');
  assert.equal(result.attempts.length,2);
  for(const attempt of result.attempts){
    assert.equal(attempt.errorCode,400);
    assert.equal(attempt.description,'Bad Request: chat not found');
    assert.equal(attempt.httpStatus,400);
  }
});

test('sendPrivateReviewTestMessage flags a chat id mismatch when Telegram echoes back a different chat', async () => {
  const {sendPrivateReviewTestMessage}=await loadModule();
  const env={BETPRO_TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'configured-chat'};
  const fetchImpl=async()=>telegramResponse(200,{ok:true,result:{message_id:1,chat:{id:'different-chat'}}});
  const result=await sendPrivateReviewTestMessage(env,fetchImpl);
  assert.equal(result.ok,true);
  assert.equal(result.chatIdMatch,false);
});

test('sendPrivateReviewTestMessage requires at least one configured private destination',async()=>{
  const {sendPrivateReviewTestMessage}=await loadModule();
  const result=await sendPrivateReviewTestMessage({},async()=>{throw new Error('must not be called');});
  assert.equal(result.ok,false);
  assert.equal(result.error,'PRIVATE_REVIEW_DESTINATION_REQUIRED');
  assert.deepEqual(result.attempts,[]);
});


function liveShadowRecord(observedAt=new Date().toISOString()){
  return{recordId:'shadow-live-1',fixtureId:'fixture-1',market:'MATCH_WINNER',selection:'HOME',odds:1.8,observedAt,state:'SHADOW_PENDING_HUMAN_REVIEW',publication:{live:true,status:'live',bet365Verified:true,fixtureId:'fixture-1',market:'MATCH_WINNER',selection:'HOME',odds:1.8,homeTeam:'Home',awayTeam:'Away',modelProbability:0.65,impliedProbability:1/1.8,edge:0.09,expectedValue:0.17}};
}
function memoryLiveKv(){
  const values=new Map();
  return{values,async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);}};
}

test('LIVE Telegram retries one explicit 5xx response while the Bet365 quote remains fresh',async()=>{
  const {sendShadowLivePendingReview}=await import('../../src/operations/shadow-live-review-telegram.js?retry=1');
  const kv=memoryLiveKv(),calls=[];
  const fetchImpl=async()=>{calls.push(calls.length+1);return calls.length===1?telegramResponse(503,{ok:false,error_code:503,description:'temporary unavailable'}):telegramResponse(200,{ok:true,result:{message_id:778,chat:{id:'private-chat'}}});};
  const result=await sendShadowLivePendingReview({LIVE_KV:kv,BETPRO_ADMIN_TOKEN:'admin'},liveShadowRecord(),'shadow-key',{token:'bot-token',chatId:'private-chat'},{fetchImpl,nowMs:Date.now()});
  assert.equal(result.ok,true);
  assert.equal(result.messageId,778);
  assert.equal(result.attempts,2);
  assert.equal(calls.length,2);
});

test('LIVE Telegram never retries a permanent 4xx response',async()=>{
  const {sendShadowLivePendingReview}=await import('../../src/operations/shadow-live-review-telegram.js?retry=2');
  const kv=memoryLiveKv(),calls=[];
  const fetchImpl=async()=>{calls.push(calls.length+1);return telegramResponse(401,{ok:false,error_code:401,description:'Unauthorized'});};
  const result=await sendShadowLivePendingReview({LIVE_KV:kv,BETPRO_ADMIN_TOKEN:'admin'},liveShadowRecord(),'shadow-key',{token:'bad-token',chatId:'private-chat'},{fetchImpl,nowMs:Date.now()});
  assert.equal(result.ok,false);
  assert.equal(result.httpStatus,401);
  assert.equal(result.attempts,1);
  assert.equal(calls.length,1);
});
