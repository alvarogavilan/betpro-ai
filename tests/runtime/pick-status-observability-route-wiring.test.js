import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/runtime/live-prematch-entrypoint-v50.js';
import { PICK_LANE_STATUS_KEY } from '../../src/operations/pick-lane-operational-status.js';

class MemoryKV {
  constructor(){ this.values=new Map(); }
  async get(key){ return this.values.get(key)??null; }
  async put(key,value){ this.values.set(key,value); }
}

function baseEnv(){ return { LIVE_KV:new MemoryKV() }; }

test('pick-status route response stays additive: every legacy field survives alongside observability',async()=>{
  const env=baseEnv();
  const response=await worker.fetch(new Request('https://example.test/api/operations/pick-status'),env,{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/json; charset=utf-8');
  const body=await response.json();
  assert.equal('forceScan' in body,true);
  assert.equal('privateReview' in body,true);
  assert.equal('safety' in body,true);
  assert.equal(body.observability.schemaVersion,'pick-status-observability-v1');
});

test('zero fixtures on the live route creates no ghost candidate in either lane',async()=>{
  const env=baseEnv();
  const response=await worker.fetch(new Request('https://example.test/api/operations/pick-status'),env,{});
  const body=await response.json();
  assert.equal(body.observability.furthestCandidate.prematch,null);
  assert.equal(body.observability.furthestCandidate.live,null);
  assert.equal(body.observability.funnel.prematch.fixturesReceived,0);
  assert.equal(body.observability.funnel.live.fixturesReceived,0);
});

test('a persisted pick-lane cycle flows through the real route into observability funnels',async()=>{
  const env=baseEnv();
  await env.LIVE_KV.put(PICK_LANE_STATUS_KEY,JSON.stringify({
    prematch:{fixturesReceived:4,eventsAnalyzed:3,quotedMarkets:2,verifiedMarkets:1,nearestBlocker:'BET365_NOT_FRESH'},
    live:{fixturesReceived:0,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'}
  }));
  const response=await worker.fetch(new Request('https://example.test/api/operations/pick-status'),env,{});
  const body=await response.json();
  assert.equal(body.observability.funnel.prematch.fixturesReceived,4);
  assert.equal(body.observability.funnel.prematch.fixturesIdentityMatched,3);
  assert.notEqual(body.observability.furthestCandidate.prematch,null);
  assert.equal(body.observability.furthestCandidate.live,null);
  assert.equal(body.observability.nearestBlocker.live.blockerCode,'API_FOOTBALL_RATE_LIMITED');
  assert.notEqual(body.observability.nearestBlocker.prematch.blockerCode,'API_FOOTBALL_RATE_LIMITED');
});

test('pick-status route keeps its GET-only contract once wrapped with observability',async()=>{
  const env=baseEnv();
  const response=await worker.fetch(new Request('https://example.test/api/operations/pick-status',{method:'POST'}),env,{});
  assert.equal(response.status,405);
  const body=await response.json();
  assert.equal(body.ok,false);
  assert.equal(body.error,'method_not_allowed');
});
