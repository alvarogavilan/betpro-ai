import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThreeSeasonCoveragePlan,
  canUseSeasonalStatisticForPickEvidence,
  createSeasonalStatisticRecord,
  selectSeasonWindow
} from '../../src/knowledge/three-season-football-coverage.js';

const sources=[
  {id:'verified-core',lane:'FOOTBALL_DATA',state:'RIGHTS_VERIFIED',subjects:['competitions','teams','players','matches','lineups','injuries','referees','form','goals','shots','home-away-splits','appearances','minutes','availability','appointments','cards','fouls','statistics','officials','starters','formation','confirmed-at','status','reported-at','source-confidence']},
  {id:'unverified-extra',lane:'FOOTBALL_DATA',state:'DISCOVERED',subjects:['suspensions','weather']}
];

function complete(entityType,domain,season){return {entityType,domain,season,expectedCount:100,verifiedCount:95,provenanceComplete:true,conflicts:0,newestObservedAt:'2026-07-20T18:00:00Z'};}

test('selects the latest unique three seasons without accidental expansion',()=>{
  assert.deepEqual(selectSeasonWindow(['2025/26','2024/25','2025/26','2023/24','2022/23']),['2025/26','2024/25','2023/24']);
  assert.deepEqual(selectSeasonWindow(['2025/26','2024/25'],3),['2025/26','2024/25']);
});

test('creates a provenance-bound seasonal statistic record',()=>{
  const result=createSeasonalStatisticRecord({
    id:'team:betis:form:2025-26',entityId:'team:real-betis',entityType:'TEAM',domain:'form',season:'2025/26',observedAt:'2026-07-20T18:00:00Z',metrics:{wins:20,draws:8,losses:10},sampleSize:38,
    provenance:{sourceId:'verified-core',sourceUrl:'https://example.test/source',retrievedAt:'2026-07-20T18:05:00Z',licence:'CONTRACTED'},
    verification:{status:'VERIFIED',checkedAt:'2026-07-20T18:06:00Z',checkedBy:'football-data'}
  });
  assert.equal(result.ok,true);
  assert.equal(canUseSeasonalStatisticForPickEvidence(result.record,{seasons:['2025/26','2024/25','2023/24'],now:'2026-07-21T00:00:00Z'}),true);
});

test('blocks malformed, stale or unverified statistics from pick evidence',()=>{
  const malformed=createSeasonalStatisticRecord({entityId:'team:x',entityType:'TEAM',domain:'invented',season:'2025/26',metrics:{wins:1},observedAt:'bad'});
  assert.equal(malformed.ok,false);
  assert.equal(malformed.blockers.includes('SUPPORTED_DOMAIN_REQUIRED'),true);
  const stale={id:'x',entityId:'team:x',entityType:'TEAM',domain:'form',season:'2025/26',metrics:{wins:1},provenance:{sourceId:'s',sourceUrl:'https://example.test',retrievedAt:'2025-01-01T00:00:00Z',licence:'OPEN'},verification:{status:'VERIFIED'}};
  assert.equal(canUseSeasonalStatisticForPickEvidence(stale,{seasons:['2025/26'],now:'2026-07-20T00:00:00Z',maxAgeDays:45}),false);
  assert.equal(canUseSeasonalStatisticForPickEvidence({...stale,provenance:{...stale.provenance,retrievedAt:'2026-07-20T00:00:00Z'},verification:{status:'UNVERIFIED'}},{seasons:['2025/26'],now:'2026-07-20T00:00:00Z'}),false);
});

test('builds broad team, player, referee, lineup and injury coverage for three seasons',()=>{
  const seasons=['2025/26','2024/25','2023/24'];
  const coverage=[];
  for(const season of seasons){
    for(const [entityType,domains] of Object.entries({TEAM:['form','goals','shots','home-away-splits'],PLAYER:['appearances','minutes','availability'],REFEREE:['appointments','cards','fouls'],MATCH:['statistics','lineups','officials'],LINEUP:['starters','formation','confirmed-at'],INJURY:['status','reported-at','source-confidence']})){
      for(const domain of domains)coverage.push(complete(entityType,domain,season));
    }
  }
  const plan=buildThreeSeasonCoveragePlan({sources,seasons,coverage,now:'2026-07-20T18:10:00Z'});
  assert.equal(plan.targetSeasonDepth,3);
  assert.equal(plan.rightsVerifiedProviderCount,1);
  assert.equal(plan.jobs.some((job)=>job.entityType==='TEAM'&&job.domain==='expected-goals'),true);
  assert.equal(plan.jobs.some((job)=>job.entityType==='PLAYER'&&job.domain==='availability'),true);
  assert.equal(plan.jobs.some((job)=>job.entityType==='REFEREE'&&job.domain==='cards'),true);
  assert.equal(plan.jobs.some((job)=>job.entityType==='LINEUP'&&job.domain==='confirmed-at'),true);
  assert.equal(plan.jobs.some((job)=>job.entityType==='INJURY'&&job.domain==='status'),true);
  assert.equal(plan.metrics.blockedEvidenceJobs,0);
  assert.equal(plan.safety.pickRulesChanged,false);
});

test('reports exact provider and coverage blockers instead of pretending completeness',()=>{
  const plan=buildThreeSeasonCoveragePlan({sources,seasons:['2025/26'],coverage:[]});
  const suspension=plan.jobs.find((job)=>job.entityType==='SUSPENSION'&&job.domain==='reason');
  const requiredTeam=plan.jobs.find((job)=>job.entityType==='TEAM'&&job.domain==='form');
  assert.equal(suspension.providers.length,0);
  assert.equal(suspension.blockers.includes('MINIMUM_TWO_SEASONS_REQUIRED'),true);
  assert.equal(suspension.blockers.includes('NO_RIGHTS_VERIFIED_PROVIDER'),true);
  assert.equal(requiredTeam.blockers.includes('INSUFFICIENT_VERIFIED_SEASON_COVERAGE'),true);
});
