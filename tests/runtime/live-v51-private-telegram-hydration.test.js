import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_CRON } from '../../src/runtime/live-prematch-schedule-v50.js';
import { schedulePrivateNearMissAfterLive, scheduleCeoCandidateAfterLive } from '../../src/runtime/live-prematch-entrypoint-v51.js';

function envWithStoredPrivateChat(){
  return {
    TELEGRAM_BOT_TOKEN:'test-token',
    LIVE_KV:{
      async get(key){
        if(key==='betpro:telegram:private-review-chat-id:v1')return JSON.stringify({chatId:'987654321'});
        return null;
      }
    }
  };
}

async function runScheduler(schedule){
  const waits=[];
  let receivedEnv=null;
  const scheduled=schedule({
    cycle:Promise.resolve({ok:true}),
    controller:{cron:LIVE_CRON,scheduledTime:Date.now()},
    env:envWithStoredPrivateChat(),
    ctx:{waitUntil(work){waits.push(work);}},
    notify:async(env)=>{receivedEnv=env;return{ok:true};}
  });
  assert.equal(scheduled,true);
  assert.equal(waits.length,1);
  await waits[0];
  assert.equal(receivedEnv?.TELEGRAM_CHAT_ID,'987654321');
  assert.equal(receivedEnv?.TELEGRAM_BOT_TOKEN,'test-token');
}

test('near-miss sender hydrates the private Telegram chat stored in LIVE_KV',async()=>{
  await runScheduler(schedulePrivateNearMissAfterLive);
});

test('CEO gated preview hydrates the private Telegram chat stored in LIVE_KV',async()=>{
  await runScheduler(scheduleCeoCandidateAfterLive);
});
