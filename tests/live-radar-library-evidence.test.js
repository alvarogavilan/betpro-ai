import test from 'node:test';
import assert from 'node:assert/strict';
import { createFootballEntity,createRegistrySnapshot } from '../src/knowledge/football-entity-registry.js';
import { attachLibraryEvidence,libraryCandidate } from '../src/operations/live-radar-verified-scan.js';

function verifiedEntity(input = {}) {
  return createFootballEntity({
    ...input,
    provenance:{ sourceUrl:`https://example.test/${input.id}`,retrievedAt:'2026-07-17T18:00:00Z',licence:'OPEN_DATA' },
    verification:{ status:'VERIFIED',checkedAt:'2026-07-17T18:01:00Z',checkedBy:'test' }
  });
}

test('builds a library candidate from a live radar event',()=>{
  const candidate=libraryCandidate({
    fixtureId:42,
    league:{ id:7,name:'Test League' },
    teams:{ home:{ id:1,name:'Alpha FC' },away:{ id:2,name:'Beta FC' } }
  });
  assert.equal(candidate.fixtureId,42);
  assert.equal(candidate.competition,'Test League');
  assert.equal(candidate.homeTeam,'Alpha FC');
  assert.equal(candidate.awayTeam,'Beta FC');
});

test('attaches verified registry evidence and reports coverage',async()=>{
  const snapshot=createRegistrySnapshot([
    verifiedEntity({ id:'competition:test',type:'COMPETITION',name:'Test League' }),
    verifiedEntity({ id:'team:alpha',type:'TEAM',name:'Alpha FC' })
  ],'2026-07-17T18:02:00Z');
  const env={ LIVE_KV:{ async get(key){
    assert.equal(key,'betpro:knowledge:football:registry');
    return JSON.stringify(snapshot);
  } } };
  const result=await attachLibraryEvidence([{ fixtureId:42,league:{ name:'Test League' },teams:{ home:{ name:'Alpha FC' },away:{ name:'Beta FC' } } }],env);
  assert.equal(result.events[0].libraryEvidence.joined,true);
  assert.equal(result.metrics.candidatesJoined,1);
  assert.equal(result.metrics.matchedEntityCount,2);
  assert.deepEqual(result.metrics.matchedTypes,['COMPETITION','TEAM']);
});

test('keeps live radar running while exposing a missing registry blocker',async()=>{
  const result=await attachLibraryEvidence([{ fixtureId:42,homeTeam:'Alpha',awayTeam:'Beta' }],{});
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].libraryEvidence.joined,false);
  assert.deepEqual(result.metrics.blockers,['KNOWLEDGE_REGISTRY_KV_UNAVAILABLE']);
  assert.equal(result.metrics.failClosed,true);
});
