import test from 'node:test';
import assert from 'node:assert/strict';
import { createFootballEntity,createRegistrySnapshot } from '../src/knowledge/football-entity-registry.js';
import { buildPickLibraryEvidence,loadPickLibraryEvidence } from '../src/knowledge/pick-library-evidence.js';

function verified(input){
  return createFootballEntity({
    ...input,
    provenance:{ sourceUrl:`https://example.test/${input.id}`,retrievedAt:'2026-07-17T18:00:00Z',licence:'OPEN_DATA' },
    verification:{ status:'VERIFIED',checkedAt:'2026-07-17T18:01:00Z',checkedBy:'test' }
  });
}

test('joins verified team, competition and player evidence with citations',()=>{
  const team=verified({ id:'team:alpha',type:'TEAM',name:'Alpha FC',aliases:['Alpha'] });
  const competition=verified({ id:'competition:test-league',type:'COMPETITION',name:'Test League' });
  const player=verified({ id:'player:one',type:'PLAYER',name:'Player One',attributes:{ teamName:'Alpha FC' } });
  const snapshot=createRegistrySnapshot([team,competition,player],'2026-07-17T18:02:00Z');
  const result=buildPickLibraryEvidence({ homeTeam:'Alpha',awayTeam:'Beta',competition:'Test League' },snapshot);
  assert.equal(result.joined,true);
  assert.equal(result.matchedEntityCount,3);
  assert.deepEqual(result.matchedTypes,['COMPETITION','PLAYER','TEAM']);
  assert.equal(result.citations.length,3);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.failClosed,true);
});

test('rejects unverified records and fails closed when nothing matches',()=>{
  const unverified=createFootballEntity({ id:'team:alpha',type:'TEAM',name:'Alpha',provenance:{ sourceUrl:'https://example.test/unverified',retrievedAt:'2026-07-17T18:00:00Z',licence:'OPEN_DATA' } });
  const result=buildPickLibraryEvidence({ homeTeam:'Alpha',awayTeam:'Beta' },createRegistrySnapshot([unverified]));
  assert.equal(result.joined,false);
  assert.deepEqual(result.blockers,['VERIFIED_LIBRARY_EVIDENCE_NOT_FOUND']);
});

test('loads the governed registry snapshot from KV',async()=>{
  const snapshot=createRegistrySnapshot([verified({ id:'team:alpha',type:'TEAM',name:'Alpha' })]);
  const env={ LIVE_KV:{ async get(key){ assert.equal(key,'betpro:knowledge:football:registry'); return JSON.stringify(snapshot); } } };
  const result=await loadPickLibraryEvidence({ homeTeam:'Alpha',awayTeam:'Beta' },env);
  assert.equal(result.joined,true);
  assert.equal(result.matchedEntityCount,1);
});

test('reports missing registry snapshot without inventing evidence',async()=>{
  const result=await loadPickLibraryEvidence({ homeTeam:'Alpha',awayTeam:'Beta' },{ LIVE_KV:{ async get(){ return null; } } });
  assert.equal(result.joined,false);
  assert.deepEqual(result.blockers,['KNOWLEDGE_REGISTRY_SNAPSHOT_MISSING']);
  assert.equal(result.citations.length,0);
});
