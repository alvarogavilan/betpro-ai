import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureResult } from '../../src/operations/automatic-shadow-settlement.js';

test('automatic settlement official-result lookup shares LIVE_KV API-Football backpressure',async()=>{
  const LIVE_KV={async get(){return null;},async put(){}};
  const calls=[];
  const result=await fixtureResult(
    {BETPRO_API_FOOTBALL_KEY:'test',LIVE_KV},
    '990001',
    {
      requestRows:async request=>{
        calls.push(request);
        return [{fixture:{status:{short:'FT'}},goals:{home:2,away:1}}];
      }
    }
  );
  assert.equal(result.ok,true);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/\/fixtures\?id=990001$/);
  assert.equal(calls[0].store,LIVE_KV,'settlement running in parallel with LIVE must share persistent rate state');
});

test('automatic settlement fails closed before provider access when fixture ID is absent',async()=>{
  let called=false;
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test'},'',{requestRows:async()=>{called=true;return[];}});
  assert.equal(result.ok,false);
  assert.equal(result.error,'FIXTURE_ID_REQUIRED');
  assert.equal(called,false);
});
