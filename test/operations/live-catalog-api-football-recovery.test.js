import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogRecoveryDates,
  liveFixtureRow,
  activeRateLimitState,
  fixtureToRadarEvent,
  squadCompatibleCatalog,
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

test('real Bulleen senior row is removed before matching against Bet365 U23 catalog',()=>{
  const seniorRow=fixture({ id:1522163,status:'NS',home:'Bulleen Lions',away:'North Sunshine Eagles' });
  seniorRow.league.name='Victoria NPL 2';
  const u23Catalog=[{ id:'68161086',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23',status:'live' }];
  const radarEvent=fixtureToRadarEvent(seniorRow);
  assert.deepEqual(squadCompatibleCatalog(radarEvent,u23Catalog),[]);
  assert.deepEqual(matchCatalogCoverageAcrossDateRows([seniorRow],u23Catalog,20),[]);
});

test('even a LIVE senior row cannot enter recovery through a Bet365 U23 event',()=>{
  const seniorLive=fixture({ id:1522163,status:'1H',home:'Bulleen Lions',away:'North Sunshine Eagles' });
  const u23Catalog=[{ id:'68161086',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23',status:'live' }];
  const result=matchCatalogBackedFixtures([seniorLive],u23Catalog,20);
  assert.equal(result.events.length,0);
  assert.equal(result.matches.length,1);
  assert.equal(result.matches[0].matched,false);
  assert.equal(result.matches[0].reason,'BET365_LIVE_SQUAD_IDENTITY_MISMATCH');
});

test('matching U23 identities remain recoverable when the API-Football row is genuinely LIVE',()=>{
  const u23Live=fixture({ id:777,status:'2H',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23' });
  const u23Catalog=[{ id:'68161086',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23',status:'live' }];
  const result=matchCatalogBackedFixtures([u23Live],u23Catalog,20);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].fixtureId,777);
  assert.equal(result.matches[0].matched,true);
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
  assert.equal(result.diagnostics.source,'bet365_live_catalog_to_api_football_date_fixtures_v3');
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

test('network recovery classifies the real senior-vs-U23 case as not covered',async()=>{
  const u23Catalog=[{ id:'68161086',home:'Bulleen Lions U23',away:'North Sunshine Eagles U23',startsAt:'2026-08-17T08:15:00Z',status:'live' }];
  const result=await recoverApiFootballLiveEventsFromBet365Catalog(
    { BETPRO_API_FOOTBALL_KEY:'test-key' },
    u23Catalog,
    {
      nowMs:Date.parse('2026-08-17T10:10:00Z'),
      requestRows:async()=>[fixture({id:1522163,status:'NS',home:'Bulleen Lions',away:'North Sunshine Eagles'})],
      fetchImpl:async()=>{ throw new Error('unused'); }
    }
  );
  assert.equal(result.events.length,0);
  assert.equal(result.diagnostics.dateRowCatalogMatches.length,0);
  assert.equal(result.diagnostics.dateRowCatalogMatchedEvents,0);
  assert.equal(result.diagnostics.reason,'BET365_CATALOG_FIXTURE_NOT_COVERED_IN_API_FOOTBALL_DATE_ROWS');
});
