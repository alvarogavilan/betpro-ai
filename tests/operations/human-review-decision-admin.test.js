import assert from 'node:assert/strict';
import test from 'node:test';
import { handleHumanReviewDecisionAdmin } from '../../src/operations/human-review-decision-admin.js';

class MemoryKV{
  constructor(entries=[]){this.values=new Map(entries);}
  async get(key){return this.values.get(key)??null;}
  async put(key,value){this.values.set(key,value);}
}

function record(){
  return {
    recordId:'record-1',
    state:'SHADOW_PENDING_HUMAN_REVIEW',
    humanReviewRequired:true,
    humanReviewApproved:false,
    externalEffectsExecuted:false,
    createdAt:'2026-07-20T08:00:00.000Z',
    odds:2.1,
    observedAt:'2026-07-20T07:50:00.000Z',
    auditTrail:[]
  };
}

function request(body,token='admin-token',method='POST'){
  return new Request('https://example.test/api/admin/picks/review/decision',{
    method,
    headers:{'content-type':'application/json','x-admin-token':token},
    ...(method==='POST'?{body:JSON.stringify(body)}:{})
  });
}

test('rejects unauthenticated decisions',async()=>{
  const response=await handleHumanReviewDecisionAdmin(request({},'wrong'),{BETPRO_ADMIN_TOKEN:'admin-token'});
  assert.equal(response.status,401);
  const body=await response.json();
  assert.equal(body.error,'unauthorized');
  assert.equal(body.externalEffectsExecuted,false);
});

test('applies an approval without publication effects',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(record())]]);
  const response=await handleHumanReviewDecisionAdmin(request({
    recordId:'record-1',
    decision:'APPROVE',
    reviewer:'alvarogavilan',
    reason:'Tesis, cuota Bet365 y riesgos revisados manualmente.',
    decidedAt:'2026-07-20T08:10:00Z'
  }),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.state,'SHADOW_APPROVED');
  assert.equal(body.record.odds,2.1);
  assert.equal(body.record.observedAt,'2026-07-20T07:50:00.000Z');
  assert.equal(body.record.externalEffectsExecuted,false);
  assert.equal(body.safety.publish,false);
  assert.equal(body.safety.telegram,false);
  assert.equal(body.safety.x,false);
});

test('requires reviewer and reason',async()=>{
  const key='betpro:shadow:picks:record-1';
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(record())]]);
  const response=await handleHumanReviewDecisionAdmin(request({recordId:'record-1',decision:'REJECT'}),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,400);
  const body=await response.json();
  assert.equal(body.blockers.includes('HUMAN_REVIEW_REVIEWER_REQUIRED'),true);
  assert.equal(body.blockers.includes('HUMAN_REVIEW_REASON_REQUIRED'),true);
});

test('blocks contradictory overwrite',async()=>{
  const key='betpro:shadow:picks:record-1';
  const decisionKey='betpro:shadow:human-review:record-1';
  const stored={recordId:'record-1',decision:'APPROVE',reviewer:'alvarogavilan',reason:'Verificado.',decidedAt:'2026-07-20T08:10:00.000Z'};
  const LIVE_KV=new MemoryKV([[key,JSON.stringify(record())],[decisionKey,JSON.stringify(stored)]]);
  const response=await handleHumanReviewDecisionAdmin(request({recordId:'record-1',decision:'REJECT',reviewer:'alvarogavilan',reason:'Cambio de criterio.'}),{BETPRO_ADMIN_TOKEN:'admin-token',LIVE_KV});
  assert.equal(response.status,409);
  const body=await response.json();
  assert.deepEqual(body.blockers,['HUMAN_REVIEW_DECISION_ALREADY_EXISTS']);
});
