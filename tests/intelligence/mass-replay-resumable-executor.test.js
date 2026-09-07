import test from 'node:test';
import assert from 'node:assert/strict';
import executor from '../../src/intelligence/mass-replay-resumable-executor.js';

function kv(){const map=new Map();return{async get(k){return map.get(k)??null;},async put(k,v){map.set(k,v);}};}

test('mass replay executor checkpoints and resumes deterministic lazy task space',async()=>{
  const store=kv();
  const event={eventId:'e1',kickoff:'2026-01-10T20:00:00.000Z',homeTeam:'A',awayTeam:'B'};
  const input={events:[event],targetsByEvent:{e1:[{market:'H2H',selection:'HOME'}]},windowsMs:[3600000],modelVersions:['m1','m2'],configVersions:['c1','c2']};
  const dependencies={decide:async()=>({action:'NO_PICK',reason:'LAB_CONTROL_NO_PICK'})};
  const first=await executor.runMassReplayChunk({experimentId:'world-lab-1',input,dependencies,store,maxEvaluations:2});
  assert.equal(first.totalSpace,4);assert.equal(first.processedThisChunk,2);assert.equal(first.totals.evaluations,2);assert.equal(first.complete,false);
  const second=await executor.runMassReplayChunk({experimentId:'world-lab-1',input,dependencies,store,maxEvaluations:2});
  assert.equal(second.processedThisChunk,2);assert.equal(second.totals.evaluations,4);assert.equal(second.totals.noPicks,4);assert.equal(second.complete,true);
  const third=await executor.runMassReplayChunk({experimentId:'world-lab-1',input,dependencies,store,maxEvaluations:2});
  assert.equal(third.processedThisChunk,0);assert.equal(third.totals.evaluations,4);assert.equal(third.complete,true);
});
