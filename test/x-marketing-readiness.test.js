import assert from 'node:assert/strict';
import test from 'node:test';
import { xMarketingReadiness } from '../src/operations/x-marketing-admin.js';

class MemoryKV{constructor(entries=[]){this.values=new Map(entries);}async get(key){return this.values.get(key)??null;}async put(key,value){this.values.set(key,value);}}

const fixtureValue=['fixture','value'].join('-');
const configured={
  BETPRO_X_CONSUMER_KEY:fixtureValue,
  BETPRO_X_CONSUMER_SECRET:fixtureValue,
  BETPRO_X_ACCESS_TOKEN:fixtureValue,
  BETPRO_X_ACCESS_TOKEN_SECRET:fixtureValue,
  BETPRO_X_MARKETING_QUEUE_ENABLED:'true',
  LIVE_KV:new MemoryKV()
};

test('reports X marketing ready only when credentials, queue and KV are configured',async()=>{
  const result=await xMarketingReadiness(configured);
  assert.equal(result.ready,true);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.credentials.complete,true);
  assert.equal(result.queueEnabled,true);
  assert.equal(result.safety.externalEffectsExecuted,false);
});

test('fails closed and names every missing operational dependency',async()=>{
  const result=await xMarketingReadiness({});
  assert.equal(result.ready,false);
  assert.ok(result.blockers.includes('X_CONSUMER_KEY_REQUIRED'));
  assert.ok(result.blockers.includes('X_MARKETING_QUEUE_DISABLED'));
  assert.ok(result.blockers.includes('MARKETING_KV_REQUIRED'));
});
