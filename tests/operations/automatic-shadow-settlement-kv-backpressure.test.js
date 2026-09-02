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

test('legacy fixture recovery requires one exact home-away match on the original date',async()=>{
  const calls=[];
  const result=await fixtureResult(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    'legacy-id',
    {
      record:{publication:{kickoff:'2026-09-01T19:00:00Z',homeTeam:'Córdoba',awayTeam:'San Lorenzo'}},
      requestRows:async request=>{
        calls.push(request.url);
        if(request.url.includes('?id='))return[];
        return[
          {fixture:{id:50,status:{short:'FT'}},teams:{home:{name:'Cordoba'},away:{name:'San Lorenzo'}},goals:{home:1,away:1}},
          {fixture:{id:51,status:{short:'FT'}},teams:{home:{name:'Other'},away:{name:'Club'}},goals:{home:3,away:0}}
        ];
      }
    }
  );
  assert.equal(result.ok,true);
  assert.equal(result.source,'api-football-exact-team-date-recovery');
  assert.deepEqual([result.home,result.away],[1,1]);
  assert.match(calls[1],/\/fixtures\?date=2026-09-01$/);
});

test('legacy recovery reports missing canonical date and teams separately',async()=>{
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test'},'legacy-id',{requestRows:async()=>[]});
  assert.equal(result.ok,false);
  assert.equal(result.error,'OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED');
});

test('exact legacy recovery still runs when the primary fixture lookup throws',async()=>{
  let calls=0;
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test'},'obsolete-id',{
    record:{publication:{kickoff:'2026-09-01T19:00:00Z',homeTeam:'Home',awayTeam:'Away'}},
    requestRows:async({url})=>{
      calls+=1;
      if(url.includes('?id='))throw new Error('primary unavailable');
      return[{fixture:{id:88,status:{short:'FT'}},teams:{home:{name:'Home'},away:{name:'Away'}},goals:{home:2,away:0}}];
    }
  });
  assert.equal(result.ok,true);
  assert.equal(result.source,'api-football-exact-team-date-recovery');
  assert.equal(calls,2);
});
