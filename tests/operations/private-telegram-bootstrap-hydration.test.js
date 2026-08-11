import test from 'node:test';
import assert from 'node:assert/strict';
import {withPrivateReviewTelegramEnv,PRIVATE_TELEGRAM_CHAT_KEY} from '../../src/operations/private-telegram-bootstrap.js';

test('stored private review chat is hydrated even when technical Alerts chat is configured',async()=>{
  let reads=0;
  const env={
    TELEGRAM_BOT_TOKEN:'private-bot-token',
    BETPRO_ALERT_BOT_TOKEN:'alert-bot-token',
    BETPRO_ALERT_CHAT_ID:'alert-chat',
    LIVE_KV:{async get(key){reads+=1;assert.equal(key,PRIVATE_TELEGRAM_CHAT_KEY);return JSON.stringify({chatId:'private-chat'});}}
  };
  const hydrated=await withPrivateReviewTelegramEnv(env);
  assert.equal(reads,1);
  assert.equal(hydrated.TELEGRAM_CHAT_ID,'private-chat');
  assert.equal(hydrated.BETPRO_ALERT_CHAT_ID,'alert-chat');
  assert.equal(hydrated.TELEGRAM_BOT_TOKEN,'private-bot-token');
});

test('explicit private review chat remains authoritative without a KV read',async()=>{
  let reads=0;
  const env={TELEGRAM_CHAT_ID:'explicit-private',BETPRO_ALERT_CHAT_ID:'alert-chat',LIVE_KV:{async get(){reads+=1;return 'other';}}};
  const hydrated=await withPrivateReviewTelegramEnv(env);
  assert.equal(hydrated,env);
  assert.equal(reads,0);
});
