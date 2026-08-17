import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverApiFootballLiveEventsFromBet365Catalog } from '../../src/operations/live-catalog-api-football-recovery.js';

function fixture({ id=501, status='2H', home='Mohammedan', away='Police' } = {}) {
  return {
    fixture:{ id,status:{ short:status,elapsed:61 } },
    league:{ id:77,name:'Test League' },
    teams:{ home:{ id:1,name:home },away:{ id:2,name:away } },
    goals:{ home:1,away:1 }
  };
}

test('date-recovered genuine LIVE fixture reaches downstream Bet365 verification even when seed catalog does not match',async()=>{
  const seedCatalog=[{
    id:'seed-1',
    home:'Bulleen Lions U23',
    away:'North Sunshine Eagles U23',
    startsAt:'2026-08-17T08:15:00Z',
    status:'live'
  }];
  const result=await recoverApiFootballLiveEventsFromBet365Catalog(
    { BETPRO_API_FOOTBALL_KEY:'test-key' },
    seedCatalog,
    {
      nowMs:Date.parse('2026-08-17T09:40:00Z'),
      requestRows:async()=>[fixture()],
      fetchImpl:async()=>{ throw new Error('unused'); }
    }
  );

  assert.equal(result.events.length,1);
  assert.equal(result.events[0].fixtureId,501);
  assert.equal(result.events[0].statisticsError,'LIVE_STATS_DEFERRED');
  assert.equal(result.diagnostics.liveRowsReceived,1);
  assert.equal(result.diagnostics.dateRowCatalogMatchedEvents,0);
  assert.equal(result.diagnostics.downstreamBet365VerificationRequired,true);
  assert.equal(result.diagnostics.failClosed,true);
  assert.equal(result.diagnostics.matches[0]?.reason,'BET365_LIVE_SQUAD_IDENTITY_MISMATCH');
  assert.equal(result.diagnostics.reason,'API_FOOTBALL_LIVE_DATE_CANDIDATES_REQUIRE_DOWNSTREAM_BET365_VERIFY');
});

test('date recovery still rejects non-LIVE fixture statuses before downstream verification',async()=>{
  const seedCatalog=[{
    id:'seed-1',home:'Alpha',away:'Beta',startsAt:'2026-08-17T09:00:00Z',status:'live'
  }];
  const result=await recoverApiFootballLiveEventsFromBet365Catalog(
    { BETPRO_API_FOOTBALL_KEY:'test-key' },
    seedCatalog,
    {
      nowMs:Date.parse('2026-08-17T09:40:00Z'),
      requestRows:async()=>[fixture({ id:502,status:'FT',home:'Alpha',away:'Beta' })],
      fetchImpl:async()=>{ throw new Error('unused'); }
    }
  );

  assert.equal(result.events.length,0);
  assert.equal(result.diagnostics.liveRowsReceived,0);
  assert.equal(result.diagnostics.dateRowCatalogMatchedEvents,1);
  assert.equal(result.diagnostics.reason,'BET365_CATALOG_FIXTURE_FOUND_BUT_NOT_LIVE_IN_API_FOOTBALL');
});
