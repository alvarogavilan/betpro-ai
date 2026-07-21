import assert from 'node:assert/strict';
import test from 'node:test';
import { runScheduledXMarketing } from '../../src/operations/x-marketing-admin.js';
import { PICK_LANE_STATUS_KEY, PICK_LANE_TELEGRAM_STATUS_KEY } from '../../src/operations/pick-lane-operational-status.js';

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('scheduled X job reports pick lanes even when X OAuth is incomplete',async()=>{
  const kv=new MemoryKV([
    ['scheduler:state:v1',JSON.stringify({source:'remote',status:'completed',metrics:{picksReadyForReview:0,providerError:'API_FOOTBALL_RATE_LIMITED'}})],
    ['scheduler:private-review:last:v1',JSON.stringify({attempted:true,ok:false,stage:'live_review_cycle',reviewRequested:false,messageReceiptPresent:false,chatReceiptPresent:false,blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED']})]
  ]);
  const calls=[];
  const fetchImpl=async(_url,options={})=>{
    const payload=JSON.parse(options.body||'{}');
    calls.push(payload);
    return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:100+calls.length,chat:{id:payload.chat_id}}})};
  };
  const env={
    LIVE_KV:kv,
    BETPRO_X_MARKETING_QUEUE_ENABLED:'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'true',
    BETPRO_ALERT_BOT_TOKEN:'token',
    BETPRO_ALERT_CHAT_ID:'private-chat'
  };
  const first=await runScheduledXMarketing(env,{fetchImpl,nowMs:Date.parse('2026-07-21T12:10:00Z')});
  assert.equal(first.skipped,'x_oauth_credentials_incomplete');
  assert.equal(first.pickOperationalNotification.notified,true);
  assert.equal(first.pickOperationalNotification.messageReceiptPresent,true);
  assert.ok(await kv.get(PICK_LANE_STATUS_KEY));
  assert.ok(await kv.get(PICK_LANE_TELEGRAM_STATUS_KEY));
  assert.equal(calls.length,2,'one X status and one independent pick-lane status are expected');
  assert.match(calls[1].text,/ESTADO REAL DE PICKS/);
  assert.match(calls[1].text,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);

  const second=await runScheduledXMarketing(env,{fetchImpl,nowMs:Date.parse('2026-07-21T12:11:00Z')});
  assert.equal(second.pickOperationalNotification.idempotent,true);
  assert.equal(calls.length,2,'unchanged X and pick-lane status must not notify again');
});