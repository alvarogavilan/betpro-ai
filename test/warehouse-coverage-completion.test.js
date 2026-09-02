import test from 'node:test';
import assert from 'node:assert/strict';
import { completionSummary, warehouseCoverageResponse } from '../src/runtime/live-prematch-entrypoint-v52.js';

function kv(seed={}){
  const data=new Map(Object.entries(seed));
  return{
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

test('warehouse completion summary is truthful and never calls an unfinished catalog complete',()=>{
  assert.deepEqual(completionSummary({
    model:'private-football-warehouse-backfill-v4',
    version:4,
    totalTargets:1242,
    completedTargets:370,
    remainingTargets:872,
    failedAttempts:2,
    cursor:370,
    requestsExecuted:512
  }),{
    model:'private-football-warehouse-backfill-v4',
    version:4,
    totalTargets:1242,
    completedTargets:370,
    remainingTargets:872,
    pendingWork:872,
    knownCompletedWork:0,
    failedAttempts:2,
    completionPct:29.79,
    cursor:370,
    pending:null,
    completed:null,
    coverageAudit:null,
    requestsExecuted:512,
    lastRunAt:null,
    completedAt:null,
    lastError:null,
    lastFailure:null,
    complete:false
  });
});

test('warehouse coverage endpoint exposes historical backfill independently from daily refresh',async()=>{
  const LIVE_KV=kv({
    'private-football-warehouse:v1:coverage':JSON.stringify({model:'private-football-warehouse-v1',private:true,counts:{'season-fixtures':606},datasets:{'season-fixtures':{count:606}},updatedAt:'2026-09-02T00:00:00.000Z'}),
    'private-football-warehouse:v1:backfill:state':JSON.stringify({model:'private-football-warehouse-backfill-v4',version:4,totalTargets:1242,completedTargets:1242,remainingTargets:0,pending:{detail:0,player:0,team:0},pendingWork:0,failedAttempts:0,cursor:1242,requestsExecuted:4000,lastRunAt:'2026-09-02T00:00:00.000Z'}),
    'private-football-warehouse:v1:daily-refresh:state:v3':JSON.stringify({model:'private-football-daily-refresh-v3',cursor:370,totalTargets:1242,totalCycles:128,totalRequests:512})
  });
  const response=await warehouseCoverageResponse({LIVE_KV});
  const body=await response.json();
  assert.equal(body.largestDatabaseClaim,false);
  assert.equal(body.historicalBackfill.complete,true);
  assert.equal(body.historicalBackfill.completionPct,100);
  assert.equal(body.currentSeasonRefresh.cursor,370);
  assert.equal(body.countSemantics,'LEGACY_MAX_PARTITION_USE_MEASURED_GLOBAL_FIXTURE_ROWS');
  assert.equal(body.measuredGlobal,null);
  assert.equal(body.counts['season-fixtures'],606);
});


test('version 5 cannot be complete before the stored-season measurement finishes',()=>{
  const summary=completionSummary({
    model:'private-football-warehouse-backfill-v5',
    version:5,
    totalTargets:2,
    completedTargets:2,
    remainingTargets:0,
    pending:{detail:0,player:0,team:0},
    pendingWork:0,
    coverageAudit:{totalTargets:2,auditedTargets:1,partitionsPresent:1,fixtureRows:30,completionPct:50,measurementComplete:false}
  });
  assert.equal(summary.complete,false);
  assert.equal(summary.coverageAudit.fixtureRows,30);
  assert.equal(summary.coverageAudit.measurementComplete,false);
});
