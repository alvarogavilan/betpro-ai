import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STATUS_VERSION,
  PICK_LANE_TELEGRAM_STATUS_KEY,
  buildPickLaneOperationalTelegramMessage,
  pickLaneOperationalSignature,
  notifyPickLaneOperationalStatus
} from '../../src/operations/pick-lane-operational-status.js';

class MemoryKV{constructor(entries=[]){this.map=new Map(entries);}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
function status(version=STATUS_VERSION){return{version,at:'2026-07-22T10:30:00.000Z',scheduler:{status:'completed',source:'remote'},prematch:{candidates:0},live:{attempted:true,fixturesReceived:0},combination:{attempted:false},overall:{verifiedReceipts:0}};}
const PREVIOUS_OPERATIONAL_SIGNATURE='betpro-pick-lanes-status-v13:previous-operational-signature';

test('current operational version forces one fresh Telegram diagnostic',()=>{
  assert.equal(STATUS_VERSION,'betpro-pick-lanes-status-v16');
  assert.equal(PICK_LANE_TELEGRAM_STATUS_KEY,'scheduler:pick-lanes:telegram-status:v14');
  assert.notEqual(PREVIOUS_OPERATIONAL_SIGNATURE,pickLaneOperationalSignature(status()));
  assert.match(buildPickLaneOperationalTelegramMessage(status()),/betpro-pick-lanes-status-v16/);
});

// 2026-08-30 (#1254, CEO-only LIVE candidate feedback without status spam): operational status
// Telegram notifications are now permanently suppressed regardless of input -- confirmed current
// by the still-passing tests/ceo-live-feedback-1254.test.js ("operational status Telegram is
// permanently suppressed while status persistence remains callable"). This subtest previously
// locked in the pre-#1254 send/idempotency behavior.
test('refreshed telemetry notification stays permanently suppressed',async()=>{
  const kv=new MemoryKV([[PICK_LANE_TELEGRAM_STATUS_KEY,JSON.stringify({signature:PREVIOUS_OPERATIONAL_SIGNATURE})]]),calls=[];
  const env={LIVE_KV:kv,BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'chat'};
  const fetchImpl=async(_url,options)=>{calls.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:321,chat:{id:'chat'}}})};};
  const first=await notifyPickLaneOperationalStatus(env,status(),{fetchImpl});
  const second=await notifyPickLaneOperationalStatus(env,status(),{fetchImpl});
  assert.equal(first.notified,false);
  assert.equal(first.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
  assert.equal(first.privateDestination,true);
  assert.equal(second.idempotent,true);
  assert.equal(calls.length,0);
});
