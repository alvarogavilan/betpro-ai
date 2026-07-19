import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShadowPickRecord, persistShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

function proposal(overrides={}){
  return {
    status:'PENDING_HUMAN_REVIEW',
    candidate:{fixtureId:'fx-1',homeTeam:'Home FC',awayTeam:'Away FC',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z',bet365Verified:true},
    committee:{approved:true,votes:[],vetoes:[]},
    sportsThesis:'La selección se apoya en una muestra histórica suficiente, contexto deportivo completo y una ventaja de mercado verificada antes de revisión humana.',
    evidence:{historical:{sampleSize:40},sporting:{recentForm:'verified'},market:{bookmakers:8}},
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
  assert.equal(first.telegramReview.error,'TELEGRAM_REVIEW_NOT_CONFIGURED');
  assert.equal(second.persisted,false);
  assert.deepEqual(second.blockers,['SHADOW_RECORD_ALREADY_EXISTS']);
  assert.ok(await LIVE_KV.get('betpro:shadow:picks:latest'));
});

test('automatically sends a governed private review request after durable persistence',async()=>{
  const LIVE_KV=new MemoryKV();
  const originalFetch=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,options={})=>{
    calls.push({url:String(url),body:JSON.parse(options.body||'{}')});
    const isSend=String(url).includes('/sendMessage');
    return new Response(JSON.stringify(isSend?{ok:true,result:{message_id:77,chat:{id:-1001}}}:{ok:true,result:true}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const result=await persistShadowPickRecord({
      LIVE_KV,
      BETPRO_ALERT_BOT_TOKEN:'token',
      BETPRO_ALERT_CHAT_ID:'-1001',
      BETPRO_ADMIN_TOKEN:'admin-secret',
      BETPRO_PUBLIC_BASE_URL:'https://betpro.example'
    },{
      proposal:proposal(),
      recordId:'record-private-review',
      now:'2026-07-16T12:02:00Z'
    });
    assert.equal(result.persisted,true);
    assert.equal(result.telegramReview.ok,true);
    assert.equal(calls.some(call=>call.url.includes('/setWebhook')),true);
    assert.equal(calls.some(call=>call.url.includes('/sendMessage')),true);
    const stored=JSON.parse(await LIVE_KV.get(result.key));
    assert.equal(stored.telegram.reviewRequested,true);
    assert.equal(stored.telegram.reviewMessageId,77);
    assert.equal(stored.externalEffectsExecuted,false);
    assert.equal(stored.auditTrail.some(item=>item?.event==='TELEGRAM_REVIEW_REQUESTED'),true);
  }finally{
    globalThis.fetch=originalFetch;
  }
});