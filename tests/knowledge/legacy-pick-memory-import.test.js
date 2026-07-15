import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLegacyImportBatch, normalizeLegacyPick, persistLegacyImport } from '../../src/knowledge/legacy-pick-memory-import.js';

class MemoryKV {
  constructor(){ this.data=new Map(); }
  async get(key){ return this.data.get(key) ?? null; }
  async put(key,value){ this.data.set(key,value); }
}

test('normalizes a graded lost legacy pick as performance memory only',()=>{
  const result=normalizeLegacyPick({id:'p1',league:'La Liga',home:'Betis',away:'Sevilla',market:'Over 2.5',odd:1.8,hit:false,graded:true});
  assert.equal(result.ok,true);
  assert.equal(result.record.result,'LOST');
  assert.equal(result.record.profitUnits,-1);
  assert.equal(result.record.certifiedSportingEvidence,false);
  assert.equal(result.record.evidenceClass,'LEGACY_PERFORMANCE_MEMORY_ONLY');
});

test('rejects unresolved or unidentifiable legacy rows',()=>{
  const result=normalizeLegacyPick({league:'Unknown'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('LEGACY_RESULT_UNRESOLVED'),true);
  assert.equal(result.blockers.includes('LEGACY_FIXTURE_IDENTITY_REQUIRED'),true);
});

test('deduplicates telegram and forecast logs and summarizes outcomes',()=>{
  const row={id:'same',league:'Premier League',home:'A',away:'B',market:'BTTS',odd:2,hit:true,graded:true};
  const batch=buildLegacyImportBatch({telegramLog:[row],forecastlog:[row,{id:'lost',league:'Serie A',home:'C',away:'D',market:'Under 3.5',odd:1.5,hit:false,graded:true}],now:'2026-07-16T12:00:00Z'});
  assert.equal(batch.accepted.length,2);
  assert.equal(batch.summary.won,1);
  assert.equal(batch.summary.lost,1);
  assert.equal(batch.summary.units,0);
  assert.equal(batch.safety.canApprovePick,false);
});

test('persists accepted rows under isolated legacy keys',async()=>{
  const kv=new MemoryKV();
  const result=await persistLegacyImport({LIVE_KV:kv},{runId:'run-1',telegramLog:[{id:'p2',league:'Bundesliga',home:'E',away:'F',market:'Corners over',odd:1.9,hit:true,graded:true}],now:'2026-07-16T12:00:00Z'});
  assert.equal(result.persisted,true);
  assert.ok(await kv.get('betpro:legacy:pick-memory:legacy:p2'));
  assert.ok(await kv.get('betpro:legacy:imports:run-1'));
});