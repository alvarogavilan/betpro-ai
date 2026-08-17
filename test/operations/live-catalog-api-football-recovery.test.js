import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogRecoveryDates,
  liveFixtureRow,
  activeRateLimitState,
  matchCatalogCoverageAcrossDateRows,
  matchCatalogBackedFixtures,
  recoverApiFootballLiveEventsFromBet365Catalog
} from '../../src/operations/live-catalog-api-football-recovery.js';

function fixture({ id=101, status='1H', home='Dinamo Minsk', away='Nizhniy Novgorod' } = {}) {
  return {
    fixture:{ id,status:{ short:status,elapsed:23 } },
    league:{ id:4,name:'Test League' },
    teams:{ home:{ id:11,name:home },away:{ id:22,name:away } },
    goals:{ home:1,away:0 }
  };
}

const catalog=[{
  id:'bet365-1',
  home:'Dynamo Minsk',
  away:'Nizhny Novgorod',
  startsAt:'2026-08-17T08:30:00Z',
  status:'live'
}];

test('catalog recovery dates are bounded and anchored to the current UTC date',()=>{
  assert.deepEqual(catalogRecoveryDates(catalog,Date.parse('2026-08-17T09:00:00Z')),['2026-08-17']);
});

test('only genuine live API-Football statuses are accepted',()=>{
  assert.equal(liveFixtureRow(fixture({status:'2H'})),true);
  assert.equal(liveFixtureRow(fixture({status:'NS'})),false);
  assert.equal(liveFixtureRow(fixture({status:'FT'})),false);
});

test('catalog-first recovery will not spend another request inside an active rate-limit window',()=>{
  const now=Date.parse('2026-08-17T09:00:00Z');
  assert.equal(activeRateLimitState(now,{ remaining:0,windowStartedAt:now-10_000 }),true);
  assert.equal(activeRateLimitState(now,{ remaining:0,windowStartedAt:now-70_000 }),false);
  assert.equal(activeRateLimitState(now,{ remaining:2,windowStartedAt:now-10_000 }),false);
});

test('date-row coverage diagnostics can identify a catalog fixture without making it live-eligible',()=>{
  const result=matchCatalogCoverageAcrossDateRows([fixture({status:'FT'})],catalog,20);
  assert.equal(result.length,1);
  assert.equal(result[0].eventId,'bet365-1');
  assert.equal(result[0].status,'FT');
  assert.equal(result[0].liveEligible,false);
});

test('catalog-backed recovery preserves strict identity matching with provider spelling aliases',()=>{
  const result=matchCatalogBackedFixtures([fixture()],catalog,20);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].fixtureId,101);
  assert.equal(result.matches[0].matched,true);
});

test('network recovery requests date fixtures and fails closed to catalog-matched live rows',async()=>{
  const requested=[];
  const result=await recoverApiFootballLiveEventsFromBet365Catalog(
    { BETPRO_API_FOOTBALL_KEY:'test-key' },
    catalog,
    {
      nowMs:Date.parse('2026-08-17T09:00:00Z'),
      requestRows:async({url})=>{ requested.push(url); return [fixture(),fixture({id:202,status:'NS',home:'Other Home',away:'Other Away'})]; },
      fetchImpl:async()=>{ throw new Error('unused'); }
    }
  );
  assert.equal(requested.length,1);
  assert.match(requested[0],/\/fixtures\?date=2026-08-17$/);
  assert.equal(result.events.length,1);
  assert.equal(result.diagnostics.recoveredEvents,1);
  assert.equal(result.diagnostics.dateRowCatalogMatchedEvents,1);
  assert.equal(result.diagnostics.failClosed,true);
});

test('network recovery reports a matching date fixture with non-live status but does not recover it',async()=>{
  const result=await recoverApiFootballLiveEventsFromBet365Catalog(
    { BETPRO_API_FOOTBALL_KEY:'test-key' },
    catalog,
    {
      nowMs:Date.parse('2026-08-17T09:00:00Z'),
      requestRows:async()=>[fixture({status:'FT'})],
      fetchImpl:async()=>{ throw new Error('unused'); }
    }
  );
  assert.equal(result.events.length,0);
  assert.equal(result.diagnostics.recoveredEvents,0);
  assert.equal(result.diagnostics.dateRowCatalogMatches.length,1);
  assert.equal(result.diagnostics.dateRowCatalogMatches[0].liveEligible,false);
  assert.equal(result.diagnostics.reason,'BET365_CATALOG_FIXTURE_FOUND_BUT_NOT_LIVE_IN_API_FOOTBALL');
});
