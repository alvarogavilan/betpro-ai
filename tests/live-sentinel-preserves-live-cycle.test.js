import assert from 'node:assert/strict';
import test from 'node:test';
import { runLiveScheduledCycle } from '../src/runtime/live-prematch-entrypoint-v50.js';
import { INTERNAL_LIVE_CRON, PREMATCH_CRON } from '../src/runtime/live-prematch-schedule-v50.js';

function baseEnv(){
  return {
    TELEGRAM_CHAT_ID:'test-private-chat',
    BETPRO_CRON_DAY_INTERVAL_MINUTES:'60'
  };
}

function noOpFollowUp(){return {ok:true};}
function noOpSettlement(){return {ok:true};}

test('LIVE sentinel false executes exactly one LIVE worker call', async()=>{
  const calls=[];
  await runLiveScheduledCycle({
    controller:{cron:'10,25,40,55 * * * *',scheduledTime:Date.parse('2026-08-21T01:10:00Z')},
    env:baseEnv(),
    ctx:{},
    scheduledWorker:async(controller,env)=>{calls.push({controller,env});return{ok:true};},
    sentinel:async()=>({ok:true,shouldTriggerPrematch:false}),
    followUp:noOpFollowUp,
    settle:noOpSettlement
  });
  assert.equal(calls.length,1);
  assert.equal(calls[0].controller.cron,INTERNAL_LIVE_CRON);
  assert.equal(calls[0].env.BETPRO_LIVE_SKIP_PREMATCH_FEED,'true');
});

test('LIVE sentinel true preserves LIVE first and adds bounded PREMATCH refresh', async()=>{
  const calls=[];
  const marks=[];
  await runLiveScheduledCycle({
    controller:{cron:'10,25,40,55 * * * *',scheduledTime:Date.parse('2026-08-21T01:25:00Z')},
    env:baseEnv(),
    ctx:{},
    scheduledWorker:async(controller,env)=>{calls.push({controller,env});return{ok:true};},
    sentinel:async()=>({ok:true,shouldTriggerPrematch:true,signature:'fresh-bet365-signature'}),
    markSentinel:async(_env,signature,nowMs)=>{marks.push({signature,nowMs});return true;},
    followUp:noOpFollowUp,
    settle:noOpSettlement
  });
  assert.equal(calls.length,2);
  assert.equal(calls[0].controller.cron,INTERNAL_LIVE_CRON,'freshness promotion must never replace the LIVE worker');
  assert.equal(calls[0].env.BETPRO_LIVE_SKIP_PREMATCH_FEED,'true');
  assert.equal(calls[1].controller.cron,PREMATCH_CRON);
  assert.equal(calls[1].env.BETPRO_LIVE_SKIP_PREMATCH_FEED,'false');
  assert.equal(marks.length,1);
  assert.equal(marks[0].signature,'fresh-bet365-signature');
});

test('failed sentinel PREMATCH refresh does not mark signature and LIVE still completes', async()=>{
  const calls=[];
  const marks=[];
  const result=await runLiveScheduledCycle({
    controller:{cron:'10,25,40,55 * * * *',scheduledTime:Date.parse('2026-08-21T01:40:00Z')},
    env:baseEnv(),
    ctx:{},
    scheduledWorker:async(controller,env)=>{
      calls.push({controller,env});
      if(controller.cron===PREMATCH_CRON)throw new Error('prematch_refresh_failed');
      return{ok:true,lane:'live'};
    },
    sentinel:async()=>({ok:true,shouldTriggerPrematch:true,signature:'retryable-signature'}),
    markSentinel:async(...args)=>{marks.push(args);return true;},
    followUp:noOpFollowUp,
    settle:noOpSettlement
  });
  assert.equal(calls.length,2);
  assert.equal(calls[0].controller.cron,INTERNAL_LIVE_CRON);
  assert.equal(result[0].status,'fulfilled');
  assert.equal(result[0].value.lane,'live');
  assert.equal(marks.length,0,'failed PREMATCH refresh must remain retryable');
});
