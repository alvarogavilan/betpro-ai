import assert from 'node:assert/strict';
import test from 'node:test';
import { persistShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

class MemoryKV{
  constructor(){this.values=new Map();}
  async get(key){return this.values.get(key)??null;}
  async put(key,value){this.values.set(key,value);}
  async delete(key){this.values.delete(key);}
}

function liveProposal(){
  return {
    status:'PENDING_HUMAN_REVIEW',
    safety:{humanReviewRequired:true},
    committee:{approved:true,verdict:'APPROVED',votes:[],vetoes:[]},
    sportsThesis:'La intensidad ofensiva, el volumen de llegadas y el precio verificado sostienen la oportunidad mientras no cambie el ritmo.',
    candidate:{fixtureId:'live-fx-1',homeTeam:'Betis',awayTeam:'Sevilla',competition:'Test League',market:'corners_live',selection:'over',line:8.5,odds:1.9,observedAt:'2026-07-20T06:30:00Z',live:true,status:'LIVE',minute:63,score:'1-1',entryCondition:'La presión continúa',invalidationCondition:'Expulsión o caída clara del ritmo',bet365Verified:true}
  };
}

test('persists a verified LIVE pick and requests private human review only',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[];
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    calls.push({url:String(url),body:JSON.parse(options.body)});
    return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:calls.length,chat:{id:'private'}}})};
  };
  try{
    const result=await persistShadowPickRecord({
      LIVE_KV,
      BETPRO_ADMIN_TOKEN:'secret',
      TELEGRAM_BOT_TOKEN:'token',
      BETPRO_ALERT_CHAT_ID:'private',
      BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
      BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
    },{proposal:liveProposal(),recordId:'live-review-record',now:'2026-07-20T06:30:01Z'});
    assert.equal(result.persisted,true);
    assert.equal(result.telegramReview.ok,true);
    assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
    assert.equal(result.record.humanReviewRequired,true);
    assert.equal(result.record.humanReviewApproved,false);
    assert.equal(result.record.telegram.sent,false);
    assert.equal(result.record.telegram.reviewRequested,true);
    assert.equal(result.record.externalEffectsExecuted,false);
    assert.deepEqual(calls.map(call=>new URL(call.url).pathname),['/bottoken/setWebhook','/bottoken/sendMessage']);
    assert.deepEqual(calls.filter(call=>call.url.endsWith('/sendMessage')).map(call=>call.body.chat_id),['private']);
    assert.equal(result.record.auditTrail.some(item=>item.event==='TELEGRAM_REVIEW_REQUESTED'),true);
  }finally{globalThis.fetch=originalFetch;}
});

test('keeps the LIVE record pending when private review delivery is not configured',async()=>{
  const LIVE_KV=new MemoryKV();
  const result=await persistShadowPickRecord({LIVE_KV},{proposal:liveProposal(),recordId:'live-blocked-record',now:'2026-07-20T06:31:01Z'});
  assert.equal(result.persisted,true);
  assert.equal(result.telegramReview.ok,false);
  assert.equal(result.telegramReview.error,'TELEGRAM_REVIEW_NOT_CONFIGURED');
  assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(result.record.humanReviewRequired,true);
  assert.equal(result.record.externalEffectsExecuted,false);
});
