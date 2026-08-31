import assert from 'node:assert/strict';
import test from 'node:test';
import { runLiveRadarScan } from '../../src/operations/live-radar-admin.js';

test('LIVE fixture acquisition shares LIVE_KV with API-Football backpressure', async()=>{
  const calls=[];
  const LIVE_KV={
    async get(){ return null; },
    async put(){}
  };
  const result=await runLiveRadarScan(
    {
      BETPRO_API_FOOTBALL_KEY:'test-live-kv-backpressure',
      LIVE_KV
    },
    {
      deferStatistics:true,
      requestRows:async request=>{
        calls.push(request);
        return [];
      }
    }
  );
  assert.equal(result.ok,true);
  assert.equal(calls.length,1,'fixtures-only scan should execute exactly the fixture acquisition request');
  assert.match(calls[0].url,/\/fixtures\?live=all$/);
  assert.equal(calls[0].store,LIVE_KV,'fixture acquisition must share persistent cross-isolate rate state');
});
