const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/telegram-review-webhook.js?private-routing=${sequence}`);}

test('callback environment selects the private bot paired with the callback chat',async()=>{
  const {privateCallbackEnvironment}=await loadModule();
  const env={BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'first-token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'111',BETPRO_TELEGRAM_BOT_TOKEN:'second-token',BETPRO_TELEGRAM_PRIVATE_CHAT_ID:'222',BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'999'};
  const adapted=privateCallbackEnvironment(env,{callback_query:{message:{chat:{id:222}}}});
  assert.equal(adapted.BETPRO_ALERT_BOT_TOKEN,'second-token');
  assert.equal(adapted.BETPRO_ALERT_CHAT_ID,'222');
});

test('unknown callback chat never falls back to a different private bot',async()=>{
  const {privateCallbackEnvironment}=await loadModule();
  const env={BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'private-token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'111',BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'999'};
  const adapted=privateCallbackEnvironment(env,{callback_query:{message:{chat:{id:333}}}});
  assert.equal(adapted,env);
});
