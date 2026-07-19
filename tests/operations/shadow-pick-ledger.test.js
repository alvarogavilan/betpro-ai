import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShadowPickRecord, persistShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

function proposal(overrides={}){
  return {
    status:'PENDING_HUMAN_REVIEW',
    candidate:{fixtureId:'fx-1',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z'},
    safety:{humanReviewRequired:true},
    ...overrides
  };
}

class MemoryKV{
  constructor(){this.values=new Map();}
  async get(key){return this.values.get(key) ?? null;}
  async put(key,value){this.values.set(key,value);}
  async delete(key){this.values.delete(key);}
}

test('builds an immutable shadow record only from a pending human-review proposal',()=>{
  const result=buildShadowPickRecord({proposal:proposal(),now:'2026-07-16T12:01:00Z',evidenceHash:'sha256:test'});
  assert.equal(result.ok,true);
  assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(result.record.externalEffectsExecuted,false);
  assert.equal(result.record.humanReviewRequired,true);
});

test('preserves the live status and entry conditions for post-approval delivery',()=>{
  const result=buildShadowPickRecord({proposal:proposal({candidate:{fixtureId:'fx-live',market:'corners_live',selection:'over',line:8.5,odds:1.9,observedAt:'2026-07-16T12:00:00Z',live:true,status:'LIVE',minute:63,score:'1-1',entryCondition:'La presión continúa',invalidationCondition:'Expulsión o cambio de ritmo'}})});
  assert.equal(result.record.publication.live,true);
  assert.equal(result.record.publication.minute,63);
  assert.equal(result.record.publication.score,'1-1');
  assert.equal(result.record.publication.entryCondition,'La presión continúa');
  assert.equal(result.record.publication.invalidationCondition,'Expulsión o cambio de ritmo');
});

test('fails closed when proposal is blocked or incomplete',()=>{
  const result=buildShadowPickRecord({proposal:proposal({status:'BLOCKED',candidate:{fixtureId:'fx-1'}})});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('PROPOSAL_NOT_PENDING_HUMAN_REVIEW'),true);
  assert.equal(result.blockers.includes('MARKET_REQUIRED'),true);
});

test('requires LIVE_KV for durable shadow evidence',async()=>{
  const result=await persistShadowPickRecord({}, {proposal:proposal()});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['LIVE_KV_REQUIRED']);
});

test('persists once and refuses silent overwrite',async()=>{
  const LIVE_KV=new MemoryKV();
  const input={proposal:proposal(),recordId:'record-1',now:'2026-07-16T12:01:00Z'};
  const first=await persistShadowPickRecord({LIVE_KV},input);
  const second=await persistShadowPickRecord({LIVE_KV},input);
  assert.equal(first.persisted,true);
  assert.equal(second.persisted,false);
  assert.deepEqual(second.blockers,['SHADOW_RECORD_ALREADY_EXISTS']);
  assert.ok(await LIVE_KV.get('betpro:shadow:picks:latest'));
});

test('automatically requests private Telegram review after durable persistence',async()=>{
  const LIVE_KV=new MemoryKV();
  const calls=[];
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    calls.push({url:String(url),body:options.body?JSON.parse(options.body):null});
    const isSend=String(url).includes('/sendMessage');
    return {ok:true,status:200,json:async()=>isSend?{ok:true,result:{message_id:81,chat:{id:'private'}}}:{ok:true,result:true}};
  };
  try{
    const result=await persistShadowPickRecord({
      LIVE_KV,
      BETPRO_ALERT_BOT_TOKEN:'token',
      BETPRO_ALERT_CHAT_ID:'private',
      BETPRO_ADMIN_TOKEN:'admin',
      BETPRO_PUBLIC_BASE_URL:'https://example.test'
    },{
      proposal:proposal({candidate:{fixtureId:'fx-2',homeTeam:'Home',awayTeam:'Away',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z'}}),
      recordId:'record-review',
      now:'2026-07-16T12:02:00Z'
    });
    assert.equal(result.persisted,true);
    assert.equal(result.telegramReview.ok,true);
    assert.equal(calls.some(call=>call.url.includes('/sendMessage')),true);
    assert.equal(result.record.telegram.reviewRequested,true);
    assert.equal(result.record.telegram.reviewMessageId,81);
    assert.equal(result.record.externalEffectsExecuted,false);
    assert.equal(result.record.auditTrail.some(item=>item?.event==='TELEGRAM_REVIEW_REQUESTED'),true);
  }finally{
    globalThis.fetch=originalFetch;
  }
});

test('keeps the candidate persisted when private Telegram is not configured',async()=>{
  const LIVE_KV=new MemoryKV();
  const result=await persistShadowPickRecord({LIVE_KV},{proposal:proposal(),recordId:'record-no-telegram',now:'2026-07-16T12:02:00Z'});
  assert.equal(result.persisted,true);
  assert.equal(result.telegramReview.ok,false);
  assert.equal(result.telegramReview.error,'TELEGRAM_REVIEW_NOT_CONFIGURED');
  assert.ok(await LIVE_KV.get(result.key));
});
