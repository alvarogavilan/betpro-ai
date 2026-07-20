import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLibraryCoverageDashboard,summarizeFootballRegistry,summarizeTrainingCatalog} from '../../src/knowledge/library-coverage-dashboard.js';

const verified=(type,id,retrievedAt='2026-07-19T00:00:00Z')=>({id,type,verification:{status:'VERIFIED'},provenance:{sourceUrl:`https://example.test/${id}`,retrievedAt,licence:'OPEN_DATA'}});

test('measures verified football entities by type and exposes gaps',()=>{
 const result=summarizeFootballRegistry({generatedAt:'2026-07-20T00:00:00Z',entities:[verified('TEAM','team-1'),verified('PLAYER','player-1'),{id:'coach-1',type:'COACH',verification:{status:'UNVERIFIED'},provenance:{}}]},'2026-07-20T00:00:00Z');
 assert.equal(result.totalEntities,3);assert.equal(result.verifiedEntities,2);assert.equal(result.verifiedByType.TEAM,1);assert.equal(result.verifiedByType.PLAYER,1);assert.equal(result.missingVerifiedTypes.includes('COMPETITION'),true);assert.equal(result.failClosed,true);
});

test('measures lawful training lifecycle instead of counting discovered sources as learned',()=>{
 const result=summarizeTrainingCatalog({version:2,items:[{subjects:['statistics'],languages:['es'],knowledge:{state:'DISCOVERED'}},{subjects:['football'],languages:['en'],knowledge:{state:'INGESTED'}},{subjects:['football'],languages:['es'],knowledge:{state:'TRAINING_READY'}}]});
 assert.equal(result.totalSources,3);assert.equal(result.rightsVerified,2);assert.equal(result.ingested,2);assert.equal(result.trainingReady,1);assert.equal(result.subjects.length,2);assert.equal(result.lawfulOnly,true);
});

test('creates a prioritized population backlog and never claims massive coverage',()=>{
 const result=buildLibraryCoverageDashboard({now:'2026-07-20T08:00:00Z',registrySnapshot:{entities:[verified('TEAM','team-1')]},trainingCatalog:{items:[{knowledge:{state:'DISCOVERED'}}]}});
 assert.equal(result.backlog.some(task=>task.priority==='P0'&&task.targetType==='PLAYER'),true);assert.equal(result.backlog.some(task=>task.targetType==='RIGHTS_REVIEW'),true);assert.equal(result.claims.globalCoverageDemonstrated,false);assert.equal(result.claims.massiveLibraryDemonstrated,false);assert.equal(result.ready,false);assert.equal(result.externalEffectsExecuted,false);
});
