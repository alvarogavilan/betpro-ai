import test from 'node:test';
import assert from 'node:assert/strict';
import { handleShadowPickLedgerAdmin } from '../../src/operations/shadow-pick-ledger-admin.js';

function proposal(){
  return {
    status:'PENDING_HUMAN_REVIEW',
    safety:{ humanReviewRequired:true },
    candidate:{ fixtureId:'fixture-1',market:'TOTAL_GOALS',selection:'OVER_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00.000Z' }
  };
}

function env(){
  const data=new Map();
  return {
    BETPRO_ADMIN_TOKEN:'secret',
    LIVE_KV:{
      async get(key){ return data.get(key) ?? null; },
      async put(key,value){ data.set(key,value); }
    },
    data
  };
}

test('persists only pending-human-review proposal with no external effects',async()=>{
  const runtime=env();
  const request=new Request('https://example.test/api/admin/picks/shadow-ledger',{
    method:'POST',
    headers:{'x-admin-token':'secret','content-type':'application/json'},
    body:JSON.stringify({proposal:proposal(),evidenceHash:'hash-1',now:'2026-07-16T12:01:00.000Z'})
  });
  const response=await handleShadowPickLedgerAdmin(request,runtime);
  const body=await response.json();
  assert.equal(response.status,201);
  assert.equal(body.ok,true);
  assert.equal(body.persisted,true);
  assert.equal(body.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(body.safety.externalEffectsExecuted,false);
  assert.equal(runtime.data.has(body.key),true);
});

test('rejects unauthorized and approved requests fail closed',async()=>{
  const runtime=env();
  const unauthorized=await handleShadowPickLedgerAdmin(new Request('https://example.test/api/admin/picks/shadow-ledger',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),runtime);
  assert.equal(unauthorized.status,401);

  const approved=await handleShadowPickLedgerAdmin(new Request('https://example.test/api/admin/picks/shadow-ledger',{
    method:'POST',headers:{'x-admin-token':'secret','content-type':'application/json'},body:JSON.stringify({proposal:proposal(),humanReviewApproved:true})
  }),runtime);
  assert.equal(approved.status,409);
  assert.equal((await approved.json()).error,'human_review_must_remain_pending');
});
