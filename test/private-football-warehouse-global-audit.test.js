import test from 'node:test';
import assert from 'node:assert/strict';
import { ingestSeasonFixtures } from '../src/intelligence/private-football-warehouse.js';
import {
  auditStoredSeasonCoverage,
  coverageAuditSummary
} from '../src/intelligence/private-football-warehouse-backfill.js';

function kv(){
  const data=new Map();
  return{
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

function fixture(id,leagueId,season){
  return{
    fixture:{id,date:`${season}-01-01T20:00:00Z`,status:{short:'FT'}},
    league:{id:leagueId,name:`League ${leagueId}`,country:'World',season},
    teams:{home:{id:id+1,name:'Home'},away:{id:id+2,name:'Away'}},
    goals:{home:1,away:0},
    score:{fulltime:{home:1,away:0}}
  };
}

test('global warehouse audit counts stored season partitions idempotently without provider calls',async()=>{
  const env={LIVE_KV:kv()};
  await ingestSeasonFixtures(env,[fixture(100,10,2024)],{leagueId:10,season:2024});
  await ingestSeasonFixtures(env,[fixture(200,20,2025)],{leagueId:20,season:2025});
  const state={
    targets:[
      {leagueId:10,season:2024},
      {leagueId:20,season:2025},
      {leagueId:30,season:2026}
    ]
  };

  const first=await auditStoredSeasonCoverage(env,state,1_788_000_000_000,2);
  assert.equal(first.auditedTargets,2);
  assert.equal(first.partitionsPresent,2);
  assert.equal(first.fixtureRows,2);
  assert.equal(first.measurementComplete,false);
  assert.equal(first.completionPct,66.67);

  const second=await auditStoredSeasonCoverage(env,{...state,coverageAudit:first},1_788_000_060_000,2);
  assert.equal(second.auditedTargets,3);
  assert.equal(second.partitionsPresent,2);
  assert.equal(second.missingPartitions,1);
  assert.equal(second.fixtureRows,2);
  assert.equal(second.measurementComplete,true);
  assert.equal(second.passes,1);

  const repeated=await auditStoredSeasonCoverage(env,{...state,coverageAudit:second},1_788_000_120_000,3);
  assert.equal(repeated.fixtureRows,2);
  assert.equal(repeated.partitionsPresent,2);
  assert.equal(coverageAuditSummary(repeated).measurementComplete,true);
});
