const assert=require('node:assert/strict');
const test=require('node:test');

async function load(){return import('../src/operations/private-telegram-readiness-admin.js');}

test('reports private Telegram ready only when token, chat and KV exist',async()=>{
  const {privateTelegramReadiness}=await load();
  const result=privateTelegramReadiness({BETPRO_TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'chat',LIVE_KV:{get(){},put(){}}});
  assert.equal(result.ready,true);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.safety.privateOnly,true);
});

test('recognizes the alert credential aliases used by private delivery',async()=>{
  const {privateTelegramReadiness}=await load();
  const result=privateTelegramReadiness({BETPRO_ALERT_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'chat',LIVE_KV:{get(){},put(){}}});
  assert.equal(result.ready,true);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.tokenSource,'BETPRO_ALERT_BOT_TOKEN');
  assert.equal(result.chatIdSource,'BETPRO_ALERT_CHAT_ID');
});

test('reports all missing private Telegram requirements without exposing secrets',async()=>{
  const {privateTelegramReadiness}=await load();
  const result=privateTelegramReadiness({});
  assert.equal(result.ready,false);
  assert.deepEqual(result.blockers,['TELEGRAM_BOT_TOKEN_REQUIRED','TELEGRAM_PRIVATE_CHAT_ID_REQUIRED','LIVE_KV_REQUIRED']);
  assert.equal('token' in result,false);
  assert.equal('chatId' in result,false);
});
