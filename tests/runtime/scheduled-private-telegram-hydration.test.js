import test from 'node:test';
import assert from 'node:assert/strict';
import {runPrematchScheduledCycle,runLiveScheduledCycle} from '../../src/runtime/live-prematch-entrypoint-v50.js';
import {PRIVATE_TELEGRAM_CHAT_KEY} from '../../src/operations/private-telegram-bootstrap.js';

function kv(chatId='777'){const store=new Map([[PRIVATE_TELEGRAM_CHAT_KEY,JSON.stringify({chatId})]]);return{async get(key){return store.get(key)??null;},async put(key,value){store.set(key,String(value));}};}
const settle=async()=>({ok:true});
const followUp=async()=>({ok:true});

test('PREMATCH scheduled cycle injects the KV-linked private Telegram chat into the worker env',async()=>{
  let captured=null;
  const env={TELEGRAM_BOT_TOKEN:'bot',LIVE_KV:kv('777')};
  await runPrematchScheduledCycle({controller:{scheduledTime:Date.now()},env,ctx:{},scheduledWorker:async(_controller,nextEnv)=>{captured=nextEnv;return{ok:true};},settle,followUp});
  assert.equal(captured?.TELEGRAM_CHAT_ID,'777');
});

test('LIVE scheduled cycle injects the KV-linked private Telegram chat before the normal LIVE worker and follow-up',async()=>{
  let workerEnv=null,followUpEnv=null;
  const env={TELEGRAM_BOT_TOKEN:'bot',LIVE_KV:kv('888')};
  await runLiveScheduledCycle({controller:{scheduledTime:Date.now()},env,ctx:{},scheduledWorker:async(_controller,nextEnv)=>{workerEnv=nextEnv;return{ok:true};},settle,followUp:async nextEnv=>{followUpEnv=nextEnv;return{ok:true};},sentinel:async()=>({ok:true,shouldTriggerPrematch:false})});
  assert.equal(workerEnv?.TELEGRAM_CHAT_ID,'888');
  assert.equal(followUpEnv?.TELEGRAM_CHAT_ID,'888');
});
