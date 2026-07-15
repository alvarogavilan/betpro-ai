import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersistentIngestionQueue,persistIngestionQueue,leaseNextIngestionTask } from '../../src/knowledge/world-football-ingestion-queue.js';

function input(){
  return {
    now:'2026-07-16T12:00:00.000Z',dailyBudget:5,reserveForLive:2,
    targets:[{country:'Spain',competitionId:'LaLiga',season:'2025',tier:'TIER_1',domains:['teams','players','fixtures','head_to_head']}],
    sources:[{provider:'api-football',sourceRef:'api-football:v3',licence:'paid-api',permitted:true,observedAt:'2026-07-16T11:00:00.000Z',domains:['teams','players','fixtures','head_to_head']}],
    coverage:{}
  };
}
function env(){ const data=new Map(); return {LIVE_KV:{async get(k){return data.get(k)??null;},async put(k,v){data.set(k,v);}},data}; }

test('builds queue without consuming live reserve',()=>{
  const result=buildPersistentIngestionQueue(input());
  assert.equal(result.ready,true);
  assert.equal(result.budget.reserveForLive,2);
  assert.equal(result.budget.scheduledRequests,3);
  assert.equal(result.queue.length,3);
  assert.equal(result.deferred.some(x=>x.reason==='DAILY_BUDGET_EXHAUSTED'),true);
});

test('persists idempotently and leases one task',async()=>{
  const runtime=env();
  const first=await persistIngestionQueue(runtime,input());
  assert.equal(first.ok,true);
  assert.equal(first.added.length,3);
  const second=await persistIngestionQueue(runtime,input());
  assert.equal(second.added.length,0);
  const leased=await leaseNextIngestionTask(runtime,{now:'2026-07-16T12:01:00.000Z',leaseMs:120000});
  assert.equal(leased.ok,true);
  assert.equal(leased.leased,true);
  assert.equal(leased.task.state,'LEASED');
  assert.equal(leased.task.attempts,1);
});

test('fails closed without KV or ready tasks',async()=>{
  assert.deepEqual((await persistIngestionQueue({},input())).blockers,['LIVE_KV_REQUIRED']);
  const empty=await persistIngestionQueue(env(),{...input(),dailyBudget:2,reserveForLive:2});
  assert.equal(empty.persisted,false);
  assert.deepEqual(empty.blockers,['NO_INGESTION_TASKS_READY']);
});
