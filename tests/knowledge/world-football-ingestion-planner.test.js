import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWorldIngestionPlan,certifyHistoricalSource,normalizeCoverageTarget,summarizeWorldCoverage } from '../../src/knowledge/world-football-ingestion-planner.js';

test('normalizes a global competition season target with all knowledge domains',()=>{
  const target=normalizeCoverageTarget({country:'Spain',competitionId:'La Liga',season:'2025',tier:'TIER_1'});
  assert.equal(target.valid,true);
  assert.equal(target.key,'spain:la-liga:2025');
  assert.equal(target.domains.includes('players'),true);
  assert.equal(target.domains.includes('head_to_head'),true);
  assert.equal(target.domains.includes('bet365_reference'),true);
});

test('rejects historical sources without explicit licence permission',()=>{
  const source=certifyHistoricalSource({provider:'provider-a',sourceRef:'dataset-1',licence:'unknown',permitted:false,observedAt:'2026-07-16T00:00:00Z',domains:['fixtures']});
  assert.equal(source.certified,false);
  assert.equal(source.blockers.includes('SOURCE_NOT_PERMITTED'),true);
});

test('reserves provider budget for live picks while scheduling historical ingestion',()=>{
  const plan=buildWorldIngestionPlan({
    dailyBudget:10,reserveForLive:4,
    targets:[{country:'Spain',competitionId:'La Liga',season:'2025',tier:'TIER_1',domains:['teams','players','fixtures','head_to_head']}],
    sources:[{provider:'licensed-provider',sourceRef:'catalog-v1',licence:'commercial-api',permitted:true,observedAt:'2026-07-16T00:00:00Z',domains:['teams','players','fixtures','head_to_head']}],
    coverage:{}
  });
  assert.equal(plan.ready,true);
  assert.equal(plan.budget.available,6);
  assert.equal(plan.counts.scheduled,4);
  assert.equal(plan.safety.publish,false);
});

test('reports blocked domains when no certified provider can supply them',()=>{
  const plan=buildWorldIngestionPlan({
    dailyBudget:5,
    targets:[{country:'Argentina',competitionId:'Liga Profesional',season:'2025',domains:['fixtures','player_statistics']}],
    sources:[{provider:'licensed-provider',sourceRef:'fixtures-only',licence:'api',permitted:true,observedAt:'2026-07-16T00:00:00Z',domains:['fixtures']}]
  });
  assert.equal(plan.deferred.some(item=>item.domain==='player_statistics'&&item.reason==='NO_CERTIFIED_SOURCE'),true);
});

test('world coverage only certifies at 98 percent or better',()=>{
  const target={country:'England',competitionId:'Premier League',season:'2025',domains:['teams','players','fixtures']};
  const result=summarizeWorldCoverage({targets:[target],coverage:{'england:premier-league:2025':{teams:true,players:true,fixtures:false}}});
  assert.equal(result.certified,false);
  assert.equal(result.blockers.includes('WORLD_COVERAGE_BELOW_98_PERCENT'),true);
});
