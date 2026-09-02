import test from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapLiveRegistrySnapshot, REGISTRY_KEY } from '../src/knowledge/live-registry-bootstrap.js';

function liveEvent(overrides = {}) {
  return {
    fixtureId:1519411,
    competitionId:244,
    competition:'Liga Pro Serie B',
    homeTeamId:11368,
    homeTeam:'Guayaquil City FC',
    awayTeamId:11403,
    awayTeam:'Manta FC',
    ...overrides
  };
}

test('persists verified API-Football competition, teams and match as a governed snapshot',async()=>{
  let stored = null;
  const env={ LIVE_KV:{
    async get(key){ assert.equal(key,REGISTRY_KEY); return stored; },
    async put(key,value){ assert.equal(key,REGISTRY_KEY); stored=value; }
  } };
  const result=await bootstrapLiveRegistrySnapshot([liveEvent()],env,{ nowMs:Date.parse('2026-07-20T08:00:00Z') });
  assert.equal(result.persisted,true);
  assert.equal(result.entitiesPrepared,4);
  assert.equal(result.inserted,4);
  const snapshot=JSON.parse(stored);
  assert.equal(snapshot.entityCount,4);
  assert.ok(snapshot.entities.every(entity=>entity.verification.status==='VERIFIED'));
  assert.ok(snapshot.entities.every(entity=>entity.provenance.licence==='API_FOOTBALL_SUBSCRIPTION'));
  assert.ok(snapshot.entities.every(entity=>entity.provenance.sourceUrl.startsWith('https://v3.football.api-sports.io/')));
});

test('merges cumulatively and never deletes existing verified registry entities',async()=>{
  // 2026-08-30 (#1248, "LIVE-linked worldwide historical coverage demand"):
  // bootstrapLiveRegistrySnapshot now also persists a live-history-demand snapshot under its own
  // KV key before merging the registry -- a single shared `stored` variable that ignores the key
  // parameter (the pre-#1248 shape of this mock) gets clobbered by that second write before the
  // registry read/merge ever happens. Keying the mock by its real `key` argument fixes this.
  const store=new Map([[REGISTRY_KEY,JSON.stringify({ schemaVersion:'1.0.0',generatedAt:'2026-07-19T00:00:00Z',entityCount:1,entities:[{
    schemaVersion:'1.0.0',id:'team:manual:legacy',type:'TEAM',name:'Legacy FC',aliases:[],country:null,competitionId:null,clubId:null,teamId:null,attributes:{},relations:[],validity:{validFrom:null,validTo:null,current:true},provenance:{sourceUrl:'https://example.test/legacy',retrievedAt:'2026-07-19T00:00:00Z',licence:'OPEN_DATA'},verification:{status:'VERIFIED',checkedAt:'2026-07-19T00:00:00Z',checkedBy:'test'}
  }]})]]);
  const env={ LIVE_KV:{ async get(key){ return store.get(key)??null; },async put(key,value){ store.set(key,value); } } };
  const result=await bootstrapLiveRegistrySnapshot([liveEvent()],env,{ nowMs:Date.parse('2026-07-20T08:00:00Z') });
  assert.equal(result.previousEntityCount,1);
  assert.equal(result.entityCount,5);
  assert.equal(result.destructiveDeletes,0);
  assert.ok(JSON.parse(store.get(REGISTRY_KEY)).entities.some(entity=>entity.id==='team:manual:legacy'));
});

test('fails closed without a writable KV binding',async()=>{
  const result=await bootstrapLiveRegistrySnapshot([liveEvent()],{});
  assert.equal(result.persisted,false);
  assert.equal(result.error,'KNOWLEDGE_REGISTRY_KV_UNAVAILABLE');
});
