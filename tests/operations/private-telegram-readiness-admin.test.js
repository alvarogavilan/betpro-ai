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
