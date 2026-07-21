import assert from 'node:assert/strict';
import test from 'node:test';
import { runScheduledXMarketing } from '../../src/operations/x-marketing-admin.js';
import { PICK_LANE_STATUS_KEY, PICK_LANE_TELEGRAM_STATUS_KEY } from '../../src/operations/pick-lane-operational-status.js';

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('scheduled X job never emits or overwrites pick-lane telemetry',async()=>{
  const kv=new MemoryKV([
    ['scheduler:state:v1',JSON.stringify({source:'remote',status:'completed',metrics:{picksReadyForReview:0,providerError:null}})]
  ]);
  const calls=[];
  const fetchImpl=async(_url,options={})=>{
    const payload=JSON.parse(options.body||'{}');
    calls.push(payload);
    return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:100,chat:{id:payload.chat_id}}})};
  };
  const env={
    LIVE_KV:kv,
    BETPRO_X_MARKETING_QUEUE_ENABLED:'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',
    BETPRO_ALERT_BOT_TOKEN:'token',
    BETPRO_ALERT_CHAT_ID:'private-chat'
  };
  const result=await runScheduledXMarketing(env,{fetchImpl,nowMs:Date.parse('2026-07-21T12:10:00Z')});
  assert.equal(result.skipped,'x_oauth_credentials_incomplete');
  assert.equal(result.operationalNotification.notified,true);
  assert.equal(Object.prototype.hasOwnProperty.call(result,'pickOperationalNotification'),false);
  assert.equal(await kv.get(PICK_LANE_STATUS_KEY),null);
  assert.equal(await kv.get(PICK_LANE_TELEGRAM_STATUS_KEY),null);
  assert.equal(calls.length,1,'only the X operational status may be sent by the X cron');
  assert.match(calls[0].text,/X AUTOMÁTICO BLOQUEADO/);
});
