const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/private-telegram-readiness-admin.js?readiness=${sequence}`);}

function kv(){return{async get(){return null;},async put(){}};}

test('readiness requires one complete private credential pair',async()=>{
  const {privateTelegramReadiness}=await loadModule();
  const ready=privateTelegramReadiness({BETPRO_TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'chat',LIVE_KV:kv()});
  assert.equal(ready.ready,true);
  assert.equal(ready.privateDestination,true);
  assert.equal(ready.tokenSource,'BETPRO_TELEGRAM_BOT_TOKEN');
  assert.equal(ready.chatIdSource,'BETPRO_TELEGRAM_PRIVATE_CHAT_ID');
});

test('technical alert chat alone never counts as private review readiness',async()=>{
  const {privateTelegramReadiness}=await loadModule();
  const blocked=privateTelegramReadiness({BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat',LIVE_KV:kv()});
  assert.equal(blocked.ready,false);
  assert.ok(blocked.blockers.includes('PRIVATE_TELEGRAM_BOT_TOKEN_REQUIRED'));
  assert.ok(blocked.blockers.includes('PRIVATE_TELEGRAM_CHAT_ID_REQUIRED'));
});

test('orphan private token and unrelated chat are never mixed',async()=>{
  const {privateTelegramReadiness}=await loadModule();
  const blocked=privateTelegramReadiness({BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'orphan',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'other-family-chat',LIVE_KV:kv()});
  assert.equal(blocked.ready,false);
});

function req(method,headers={}){return new Request('https://betpro.test/api/admin/picks/review/telegram-test',{method,headers});}

test('the Telegram transport test endpoint requires the admin token',async()=>{
  const {handlePrivateReviewTelegramTestAdmin}=await loadModule();
  const response=await handlePrivateReviewTelegramTestAdmin(req('POST'),{BETPRO_ADMIN_TOKEN:'secret'});
  assert.equal(response.status,401);
});

test('the Telegram transport test endpoint only accepts POST',async()=>{
  const {handlePrivateReviewTelegramTestAdmin}=await loadModule();
  const response=await handlePrivateReviewTelegramTestAdmin(req('GET',{'x-admin-token':'secret'}),{BETPRO_ADMIN_TOKEN:'secret'});
  assert.equal(response.status,405);
});

test('a real successful test send reports a receipt with the shadow-ledger-untouched safety flags, never the token or chat id', async () => {
  const {handlePrivateReviewTelegramTestAdmin}=await loadModule();
  const originalFetch=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true,result:{message_id:99,chat:{id:'chat-value'}}}),{status:200,headers:{'content-type':'application/json'}});};
  try{
    const response=await handlePrivateReviewTelegramTestAdmin(req('POST',{'x-admin-token':'secret'}),{BETPRO_ADMIN_TOKEN:'secret',BETPRO_TELEGRAM_BOT_TOKEN:'token-value',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'chat-value'});
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.ok,true);
    assert.equal(payload.test,true);
    assert.equal(payload.messageId,99);
    assert.equal(payload.chatIdMatch,true);
    assert.deepEqual(payload.safety,{shadowLedgerTouched:false,liveKvTouched:false,realPick:false});
    const serialized=JSON.stringify(payload);
    assert.equal(serialized.includes('token-value'),false);
    assert.equal(serialized.includes('chat-value'),false);
    assert.equal(calls[0].url.includes('token-value'),true,'the token is used to reach Telegram, just never echoed back in the response');
  } finally { globalThis.fetch=originalFetch; }
});
