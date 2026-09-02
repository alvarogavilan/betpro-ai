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

test('persists a verified LIVE pick pending human review with zero Telegram effects',async()=>{
  const LIVE_KV=new MemoryKV();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('network must not be used during persistence');};
  try{
    const result=await persistShadowPickRecord({
      LIVE_KV,
      TELEGRAM_BOT_TOKEN:'token',
      BETPRO_ALERT_CHAT_ID:'private',
      BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
      BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
    },{proposal:liveProposal(),recordId:'live-review-record',now:'2026-07-20T06:30:01Z'});
    assert.equal(result.persisted,true);
    assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
    assert.equal(result.record.humanReviewRequired,true);
    assert.equal(result.record.humanReviewApproved,false);
    assert.equal(result.record.telegram.sent,false);
    assert.equal(result.record.telegram.reviewRequested,false);
    assert.equal(result.record.externalEffectsExecuted,false);
    assert.equal(result.externalEffectsExecuted,false);
    assert.deepEqual(result.record.auditTrail,[]);
  }finally{globalThis.fetch=originalFetch;}
});

test('keeps a LIVE record pending even when Telegram is fully configured',async()=>{
  const LIVE_KV=new MemoryKV();
  // 2026-09-01 (commit 77983864, "protect shadow review and CEO override at 1.40/60s"):
  // MAX_LIVE_REVIEW_AGE_MS tightened the LIVE quote-freshness ceiling to 60s -- this fixture's
  // observedAt-to-now gap must stay within that window (30s here), not the previously
  // acceptable 61s.
  const result=await persistShadowPickRecord({
    LIVE_KV,
    TELEGRAM_BOT_TOKEN:'token',
    BETPRO_ALERT_CHAT_ID:'private',
    BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
  },{proposal:liveProposal(),recordId:'live-no-effects-record',now:'2026-07-20T06:30:30Z'});
  assert.equal(result.persisted,true);
  assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(result.record.humanReviewRequired,true);
  assert.equal(result.record.externalEffectsExecuted,false);
  assert.equal(result.record.telegram.reviewRequested,false);
});
