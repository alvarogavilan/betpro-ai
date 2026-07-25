import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSettlement, handleShadowSettlementAdmin } from '../../src/operations/shadow-settlement-admin.js';

class MemoryKV{
  constructor(entries=[]){this.values=new Map(entries);}
  async get(key){return this.values.get(key)??null;}
  async put(key,value){this.values.set(key,value);}
}

function approvedRecord(overrides={}){
  return {
    recordId:'record-1',
    state:'SHADOW_APPROVED',
    createdAt:'2026-07-20T08:00:00.000Z',
    observedAt:'2026-07-20T07:50:00.000Z',
    odds:2,
    publication:{odds:2},
    externalEffectsExecuted:false,
    auditTrail:[],
    ...overrides
  };
}

function request(body,token='admin-token'){
  return new Request('https://example.test/api/admin/picks/settlement',{
    method:'POST',
    headers:{'content-type':'application/json','x-admin-token':token},
    body:JSON.stringify(body)
  });
}

const explanation='El equipo seleccionado ganó 2-0 y confirmó la superioridad prevista durante el análisis.';

test('calculates CLV from captured and closing odds',()=>{
  const result=buildSettlement(approvedRecord(),{outcome:'WON',closingOdds:1.8,settledAt:'2026-07-20T10:00:00Z',explanation});
  assert.equal(result.ok,true);
  assert.equal(result.settlement.clv,0.111111);
  assert.equal(result.settlement.capturedOdds,2);
  assert.equal(result.settlement.closingOdds,1.8);
  assert.equal(result.settlement.explanation,explanation);
});

test('settles an approved record by immutable record id',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(approvedRecord())]]);
  const response=await handleShadowSettlementAdmin(request({recordId:'record-1',outcome:'WON',closingOdds:1.8,settledAt:'2026-07-20T10:00:00Z',explanation}),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.state,'SETTLED');
  assert.equal(body.settlement.clv,0.111111);
  assert.equal(body.record.resultExplanation,explanation);
  assert.equal(body.record.observedAt,'2026-07-20T07:50:00.000Z');
  assert.equal(body.record.odds,2);
  assert.equal(body.record.externalEffectsExecuted,false);
  assert.equal(body.safety.publish,false);
});

test('requires a meaningful post-match explanation',()=>{
  const result=buildSettlement(approvedRecord(),{outcome:'WON',closingOdds:1.8,settledAt:'2026-07-20T10:00:00Z'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('RESULT_EXPLANATION_REQUIRED'),true);
});

test('blocks settlement before approval',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(approvedRecord({state:'SHADOW_PENDING_HUMAN_REVIEW'}))]]);
  const response=await handleShadowSettlementAdmin(request({recordId:'record-1',outcome:'LOST',closingOdds:2.1,explanation}),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,409);
  const body=await response.json();
  assert.equal(body.blockers.includes('APPROVED_PICK_REQUIRED'),true);
});

test('refuses a second settlement',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(approvedRecord({state:'SETTLED',settlement:{settled:true}}))]]);
  const response=await handleShadowSettlementAdmin(request({recordId:'record-1',outcome:'VOID',closingOdds:2,explanation}),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,409);
  const body=await response.json();
  assert.equal(body.blockers.includes('PICK_ALREADY_SETTLED'),true);
});

test('requires admin authentication',async()=>{
  const response=await handleShadowSettlementAdmin(request({recordId:'record-1',outcome:'WON',closingOdds:1.8,explanation},'wrong'),{BETPRO_ADMIN_TOKEN:'admin-token'});
  assert.equal(response.status,401);
});