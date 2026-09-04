import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateVenueAltitudeBackfillStep } from '../../src/intelligence/private-venue-altitude-backfill.js';
import { runPrivateWarehouseBackfillStep, CATALOG_KEY } from '../../src/intelligence/private-football-warehouse-backfill.js';
import { runPrivateFootballDailyRefresh } from '../../src/intelligence/private-football-daily-refresh-v3.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';

// Demonstrates requirement 7 (P0, real production evidence: the account's real daily quota was
// observed fully exhausted mid-day): the real backfill/warehouse-expansion lanes now tag every
// real API-Football call they make as lane:'backfill', so api-football-backpressure.js's new
// lane-aware daily reservation actually governs them -- not just their existing static
// per-cycle request-count knobs. Each test injects a fake requestRows/requestObject (this repo's
// existing convention, see tests/intelligence/private-team-season-statistics-backfill.test.js)
// that captures the FULL options object passed by the real apiCall() helper, so the assertion is
// on the real production code path, not a reimplementation of it.

function kv(seed = {}) { const data = new Map(Object.entries(seed)); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
const catalogSeed = () => JSON.stringify({ competitions: [{ id: 39, name: 'Premier League', country: 'England', seasons: [{ year: 2025, current: true }] }] });

test('private-venue-altitude-backfill.js tags its real /venues call as lane:"backfill"', async () => {
  const env = { LIVE_KV: kv({ [CATALOG_KEY]: catalogSeed() }), BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_PRIVATE_VENUE_ALTITUDE_BACKFILL_ENABLED: 'true' };
  await ingestSeasonFixtures(env, [{
    fixture: { id: 9001, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, venue: { id: 555, name: 'Old Trafford', city: 'Manchester' } },
    league: { id: 39, name: 'Premier League', country: 'England', season: 2025 },
    teams: { home: { id: 33, name: 'Team33' }, away: { id: 34, name: 'Team34' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  }], { leagueId: 39, season: 2025 });

  const capturedOptions = [];
  const requestRows = async (options) => { capturedOptions.push(options); return [{ id: 555, name: 'Old Trafford', city: 'Manchester', country: 'England' }]; };
  const result = await runPrivateVenueAltitudeBackfillStep(env, { nowMs: 1, requestRows, maxRequests: 1 });
  assert.equal(result.ok, true);
  assert.ok(capturedOptions.length >= 1, 'expected at least one real /venues call to have been made');
  assert.ok(capturedOptions.every(options => options.lane === 'backfill'), `expected every real request to be tagged lane:"backfill", got ${JSON.stringify(capturedOptions.map(o => o.lane))}`);
});

test('private-football-warehouse-backfill.js tags its real requests (e.g. /leagues discovery) as lane:"backfill"', async () => {
  const env = { LIVE_KV: kv(), BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED: 'true' };
  const capturedOptions = [];
  const requestRows = async (options) => { capturedOptions.push(options); return []; };
  const result = await runPrivateWarehouseBackfillStep(env, { nowMs: 1, requestRows, maxRequests: 1 });
  assert.equal(result.ok, true);
  assert.ok(capturedOptions.length >= 1, 'expected at least the /leagues discovery call to have been made');
  assert.ok(capturedOptions.every(options => options.lane === 'backfill'), `expected every real request to be tagged lane:"backfill", got ${JSON.stringify(capturedOptions.map(o => o.lane))}`);
});

test('private-football-daily-refresh-v3.js tags its real requests as lane:"backfill"', async () => {
  const env = { LIVE_KV: kv({ [CATALOG_KEY]: catalogSeed() }), BETPRO_API_FOOTBALL_KEY: 'secret' };
  const capturedOptions = [];
  const requestRows = async (options) => { capturedOptions.push(options); return [{ fixture: { id: 1, status: { short: 'FT' } } }]; };
  const result = await runPrivateFootballDailyRefresh(env, { nowMs: 1, requestRows });
  assert.equal(result.ok, true);
  assert.ok(capturedOptions.length >= 1, 'expected at least one real fixtures-refresh call to have been made');
  assert.ok(capturedOptions.every(options => options.lane === 'backfill'), `expected every real request to be tagged lane:"backfill", got ${JSON.stringify(capturedOptions.map(o => o.lane))}`);
});
