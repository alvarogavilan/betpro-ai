const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/private-review-telegram-sender.js?private=${sequence}`);}

test('complete private review destination takes precedence over technical alerts',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({
    BETPRO_TELEGRAM_BOT_TOKEN:'private-token',
    BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'private-chat',
    BETPRO_ALERT_BOT_TOKEN:'alert-token',
    BETPRO_ALERT_CHAT_ID:'alert-chat'
  });
  assert.equal(credentials.token,'private-token');
  assert.equal(credentials.chatId,'private-chat');
  assert.equal(credentials.tokenSource,'BETPRO_TELEGRAM_BOT_TOKEN');
  assert.equal(credentials.chatIdSource,'BETPRO_TELEGRAM_PRIVATE_CHAT_ID');
  assert.equal(credentials.privateDestination,true);
});

test('an orphan private token is never mixed with a chat from another credential family',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({
    BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'orphan-private-token',
    BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'unpaired-private-chat',
    BETPRO_ALERT_BOT_TOKEN:'alert-token',
    BETPRO_ALERT_CHAT_ID:'alert-chat'
  });
  assert.equal(credentials.token,'alert-token');
  assert.equal(credentials.chatId,'alert-chat');
  assert.equal(credentials.tokenSource,'BETPRO_ALERT_BOT_TOKEN');
  assert.equal(credentials.chatIdSource,'BETPRO_ALERT_CHAT_ID');
  assert.equal(credentials.privateDestination,false);
});

test('alert remains a backwards-compatible complete final fallback',async()=>{
  const {privateReviewTelegramCredentials}=await loadModule();
  const credentials=privateReviewTelegramCredentials({BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'alert-chat'});
  assert.equal(credentials.token,'alert-token');
  assert.equal(credentials.chatId,'alert-chat');
  assert.equal(credentials.privateDestination,false);
});

test('production handoff imports the private destination resolver',()=>{
  const source=fs.readFileSync('src/orchestration/pick-review-handoff.js','utf8');
  assert.match(source,/private-review-telegram-sender\.js/);
  assert.doesNotMatch(source,/import\('\.\.\/operations\/private-telegram-pick-admin\.js'\)/);
});