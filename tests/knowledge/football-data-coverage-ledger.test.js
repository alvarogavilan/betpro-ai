import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFootballDataSource,
  createCoverageObservation,
  buildFootballDataCoverageLedger,
  COVERAGE_COMPLETION_THRESHOLD
} from '../../src/knowledge/football-data-coverage-ledger.js';

const NOW='2026-07-21T00:30:00.000Z';
function source(overrides={}){
  return {
    id:'api-football-data',name:'API Football Data',provider:'api-football',integrationState:'ACTIVE',rightsState:'RIGHTS_VERIFIED',
    subjects:['teams','players','referees','matches','lineups','injuries','suspensions','stadiums'],competitionIds:['la-liga'],seasons:['2025','2024','2023'],
    sourceUrl:'https://provider.example/data',licence:'contracted-api',contractReference:'contract-1',rightsVerifiedAt:'2026-07-01T00:00:00Z',lastHealthyAt:'2026-07-20T23:00:00Z',...overrides
  };
}
function observation(overrides={}){
  return {
    id:'obs-1',sourceId:'api-football-data',competitionId:'la-liga',entityType:'TEAM',domain:'form',season:'2025',expectedCount:20,verifiedCount:20,
    newestObservedAt:'2026-07-20T20:00:00Z',retrievedAt:'2026-07-20T20:05:00Z',provenanceComplete:true,conflicts:0,
    sourceUrl:'https://provider.example/data/teams',licence:'contracted-api',...overrides
  };
}

test('a source is pick-evidence eligible only with active integration and verified rights metadata',()=>{
  const valid=createFootballDataSource(source());
  assert.equal(valid.ok,true);
  assert.equal(valid.source.pickEvidenceEligible,true);

  const unreviewed=createFootballDataSource(source({rightsState:'REVIEW_REQUIRED',licence:null,contractReference:null,rightsVerifiedAt:null}));
  assert.equal(unreviewed.ok,true);
  assert.equal(unreviewed.source.pickEvidenceEligible,false);

  const incomplete=createFootballDataSource(source({contractReference:null}));
  assert.equal(incomplete.ok,false);
  assert.ok(incomplete.blockers.includes('CONTRACT_REFERENCE_REQUIRED'));
  assert.equal(incomplete.source.pickEvidenceEligible,false);
});

test('coverage observations require supported domains, provenance and positive expected counts',()=>{
  const valid=createCoverageObservation(observation());
  assert.equal(valid.ok,true);
  assert.equal(valid.observation.verifiedCount,20);

  const invalid=createCoverageObservation(observation({domain:'invented',expectedCount:0,sourceUrl:null,licence:null}));
  assert.equal(invalid.ok,false);
  for(const blocker of ['SUPPORTED_ENTITY_DOMAIN_REQUIRED','EXPECTED_COUNT_REQUIRED','SOURCE_URL_REQUIRED','LICENCE_REQUIRED'])assert.ok(invalid.blockers.includes(blocker));
});

test('ledger reports verified truth without claiming that an incomplete database is finished',()=>{
  const ledger=buildFootballDataCoverageLedger({
    sources:[source()],
    observations:[observation()],
    competitionIds:['la-liga'],
    seasons:['2025','2024','2023'],
    now:NOW
  });
  assert.equal(ledger.model,'betpro-football-data-coverage-ledger-v1');
  assert.deepEqual(ledger.seasons,['2025','2024','2023']);
  assert.equal(ledger.metrics.eligibleSourceCount,1);
  assert.equal(ledger.metrics.verifiedRecords,20);
  assert.equal(ledger.coverage[0].completion,1);
  assert.equal(ledger.coverage[0].ready,true);
  assert.equal(ledger.truth.fullyIngested,false);
  assert.ok(ledger.metrics.blockedEvidenceJobs>0);
  assert.ok(ledger.nextJobs.some(job=>job.priority==='P0'));
  assert.equal(ledger.safety.externalEffectsExecuted,false);
});

test('stale, conflicting or sub-90-percent slices remain blocked',()=>{
  assert.equal(COVERAGE_COMPLETION_THRESHOLD,0.9);
  const ledger=buildFootballDataCoverageLedger({
    sources:[source()],
    observations:[
      observation({id:'stale',domain:'goals',verifiedCount:20,newestObservedAt:'2025-01-01T00:00:00Z'}),
      observation({id:'conflict',domain:'shots',verifiedCount:20,conflicts:1}),
      observation({id:'partial',domain:'home-away-splits',verifiedCount:17})
    ],
    competitionIds:['la-liga'],seasons:['2025','2024','2023'],now:NOW
  });
  const byDomain=new Map(ledger.coverage.map(entry=>[entry.domain,entry]));
  assert.ok(byDomain.get('goals').blockers.includes('COVERAGE_STALE_OR_UNDATED'));
  assert.ok(byDomain.get('shots').blockers.includes('UNRESOLVED_DATA_CONFLICTS'));
  assert.ok(byDomain.get('home-away-splits').blockers.includes('COVERAGE_BELOW_90_PERCENT'));
  assert.equal(ledger.truth.fullyIngested,false);
});

test('observations from sources without verified rights are excluded from usable coverage',()=>{
  const ledger=buildFootballDataCoverageLedger({
    sources:[source({rightsState:'REVIEW_REQUIRED',licence:null,contractReference:null,rightsVerifiedAt:null})],
    observations:[observation()],competitionIds:['la-liga'],seasons:['2025','2024'],now:NOW
  });
  assert.equal(ledger.metrics.eligibleSourceCount,0);
  assert.equal(ledger.metrics.observationCount,0);
  assert.equal(ledger.metrics.verifiedRecords,0);
  assert.equal(ledger.truth.unverifiedDataUsedForPicks,false);
  assert.ok(ledger.nextJobs.every(job=>job.providers.length===0));
});