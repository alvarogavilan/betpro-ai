import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runPrivateFixtureWeatherBackfillStep,
  getPrivateFixtureWeatherBackfillState,
  needsWeatherFetch,
  nearestHourlyReading,
  discoverWeatherTargetsFromPartition
} from '../src/intelligence/private-fixture-weather-backfill.js';
import { ingestSeasonFixtures, ingestFixtureWeather, readFixtureDetail } from '../src/intelligence/private-football-warehouse.js';
import { upsertPrivateStadiumContext } from '../src/intelligence/private-stadium-context.js';
import { CATALOG_KEY } from '../src/intelligence/private-football-warehouse-backfill.js';

function kv(seed = {}) { const data = new Map(Object.entries(seed)); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
const NOW_MS = Date.parse('2026-09-02T12:00:00Z');
const catalogSeed = JSON.stringify({ competitions: [{ id: 10, name: 'League', country: 'Bolivia', seasons: [{ year: 2026, current: true }] }] });
function seededEnv() { return { LIVE_KV: kv({ [CATALOG_KEY]: catalogSeed }), BETPRO_PRIVATE_FIXTURE_WEATHER_BACKFILL_ENABLED: 'true' }; }
function fixtureRow(id, dateIso) {
  return {
    fixture: { id, date: dateIso, status: { short: 'NS' }, venue: { id: 556, name: 'Estadio Hernando Siles', city: 'La Paz' } },
    league: { id: 10, name: 'League', country: 'Bolivia', season: 2026 },
    teams: { home: { id: 1, name: 'Alpha' }, away: { id: 2, name: 'Beta' } },
    goals: { home: null, away: null }
  };
}
function hourlyPayload() {
  return { hourly: { time: ['2026-09-02T14:00:00Z', '2026-09-02T15:00:00Z', '2026-09-02T16:00:00Z'], temperature_2m: [10, 9.2, 8.5], precipitation: [0, 0, 0.2], wind_speed_10m: [8, 12, 14], wind_direction_10m: [180, 190, 200] } };
}

test('skips cleanly when disabled or the catalog is not ready yet', async () => {
  const disabled = await runPrivateFixtureWeatherBackfillStep({ LIVE_KV: kv() });
  assert.equal(disabled.skipped, true);
  assert.equal(disabled.reason, 'PRIVATE_FIXTURE_WEATHER_BACKFILL_DISABLED');

  const noCatalog = await runPrivateFixtureWeatherBackfillStep({ LIVE_KV: kv(), BETPRO_PRIVATE_FIXTURE_WEATHER_BACKFILL_ENABLED: 'true' });
  assert.equal(noCatalog.skipped, true);
  assert.equal(noCatalog.reason, 'WAREHOUSE_CATALOG_NOT_READY');
});

test('discovers a real near-term fixture, fetches a real forecast reading using the venue\'s real coordinates, and ingests the nearest real hourly reading to kickoff', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3001, '2026-09-02T15:00:00Z')], { leagueId: 10, season: 2026 });
  await upsertPrivateStadiumContext(env, { venueId: 556, name: 'Estadio Hernando Siles', city: 'La Paz', country: 'Bolivia', lat: -16.5, lon: -68.15, elevationM: 3637 });

  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    const parsed = new URL(String(url));
    assert.equal(parsed.hostname, 'api.open-meteo.com', 'an upcoming fixture must use the forecast endpoint, not the archive one');
    assert.equal(parsed.searchParams.get('latitude'), '-16.5');
    assert.equal(parsed.searchParams.get('longitude'), '-68.15');
    return { ok: true, json: async () => hourlyPayload() };
  };

  const result = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS, fetchImpl, maxRequests: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.requests, 1);
  assert.equal(result.pendingFixtures, 0);
  assert.equal(calls.length, 1);

  const detail = await readFixtureDetail(env, 3001);
  assert.equal(detail.weather.mode, 'forecast');
  assert.equal(detail.weather.temperatureC, 9.2);
  assert.equal(detail.weather.windKph, 12);
  assert.equal(detail.weather.windDirectionDeg, 190);
  assert.equal(detail.weather.precipitationMm, 0);
  assert.equal(detail.weather.observedAt, '2026-09-02T15:00:00Z');

  // A fixture whose forecast was already resolved this cycle must not be re-queued/re-fetched
  // on the very next cycle inside the refresh window.
  const second = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS + 60_000, fetchImpl, maxRequests: 2 });
  assert.equal(second.requests, 0);
});

test('a fixture whose venue has no real coordinates yet is skipped honestly -- never a fabricated weather reading, never a wasted request', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3002, '2026-09-02T15:00:00Z')], { leagueId: 10, season: 2026 });
  // No upsertPrivateStadiumContext call -- this venue has no resolved coordinates yet.
  const result = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS, fetchImpl: async () => { throw new Error('must not fetch without real coordinates'); }, maxRequests: 2 });
  assert.equal(result.requests, 0);
  assert.deepEqual(result.completedFixtures, [{ fixtureId: 'api-football:fixture:3002', outcome: 'VENUE_COORDINATES_UNAVAILABLE' }]);
  const detail = await readFixtureDetail(env, 3002);
  assert.equal(detail?.weather, undefined, 'no weather field should ever be written when coordinates are unavailable');
});

test('a fixture whose kickoff has already passed switches to the real archive/historical endpoint and never refetches again', async () => {
  const env = seededEnv();
  const pastKickoffIso = '2026-08-30T15:00:00Z'; // well before NOW_MS, and before NOW_MS - windowBeforeMs is NOT true here (2.x days back, inside the 3-day discovery window)
  await ingestSeasonFixtures(env, [fixtureRow(3003, pastKickoffIso)], { leagueId: 10, season: 2026 });
  await upsertPrivateStadiumContext(env, { venueId: 556, name: 'Estadio Hernando Siles', city: 'La Paz', country: 'Bolivia', lat: -16.5, lon: -68.15, elevationM: 3637 });

  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    const parsed = new URL(String(url));
    assert.equal(parsed.hostname, 'archive-api.open-meteo.com', 'a fixture whose kickoff has passed must use the archive endpoint');
    return { ok: true, json: async () => ({ hourly: { time: ['2026-08-30T15:00:00Z'], temperature_2m: [18.4], precipitation: [1.2], wind_speed_10m: [22], wind_direction_10m: [270] } }) };
  };
  const result = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS, fetchImpl, maxRequests: 2 });
  assert.equal(result.requests, 1);
  const detail = await readFixtureDetail(env, 3003);
  assert.equal(detail.weather.mode, 'historical');
  assert.equal(detail.weather.temperatureC, 18.4);

  // A real historical reading is a fixed fact -- it must never be refetched on a later cycle.
  const second = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS + 3600_000, fetchImpl: async () => { throw new Error('must not refetch a real historical reading'); }, maxRequests: 2 });
  assert.equal(second.requests, 0);
});

test('a real Open-Meteo failure degrades to an honest "not available" outcome, never a fabricated reading', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3004, '2026-09-02T15:00:00Z')], { leagueId: 10, season: 2026 });
  await upsertPrivateStadiumContext(env, { venueId: 556, name: 'Estadio Hernando Siles', city: 'La Paz', country: 'Bolivia', lat: -16.5, lon: -68.15, elevationM: 3637 });
  const result = await runPrivateFixtureWeatherBackfillStep(env, { nowMs: NOW_MS, fetchImpl: async () => { throw new Error('network down'); }, maxRequests: 2 });
  assert.equal(result.requests, 1);
  assert.deepEqual(result.completedFixtures, [{ fixtureId: 'api-football:fixture:3004', outcome: 'WEATHER_LOOKUP_FAILED' }]);
  const detail = await readFixtureDetail(env, 3004);
  assert.equal(detail?.weather, undefined);
});

test('needsWeatherFetch: never refetches a real historical reading, refreshes a stale forecast, and requires a fetch for a match that should be over', () => {
  assert.equal(needsWeatherFetch(null, NOW_MS + 3600_000, NOW_MS), true);
  assert.equal(needsWeatherFetch({ mode: 'historical', fetchedAt: new Date(NOW_MS - 100).toISOString() }, NOW_MS - 100_000, NOW_MS), false);
  assert.equal(needsWeatherFetch({ mode: 'forecast', fetchedAt: new Date(NOW_MS - 60_000).toISOString() }, NOW_MS + 3600_000, NOW_MS), false, 'a fresh forecast (fetched under the refresh cadence) should not be refetched yet');
  assert.equal(needsWeatherFetch({ mode: 'forecast', fetchedAt: new Date(NOW_MS - 7 * 3600_000).toISOString() }, NOW_MS + 3600_000, NOW_MS), true, 'a stale forecast should refresh');
  assert.equal(needsWeatherFetch({ mode: 'forecast', fetchedAt: new Date(NOW_MS - 60_000).toISOString() }, NOW_MS - 4 * 3600_000, NOW_MS), true, 'a forecast for a match that is already long over must be replaced by the real historical reading');
});

test('nearestHourlyReading picks the real hourly index closest to kickoff and returns null on an unusable payload', () => {
  const reading = nearestHourlyReading(hourlyPayload().hourly, Date.parse('2026-09-02T15:10:00Z'));
  assert.equal(reading.observedAt, '2026-09-02T15:00:00Z');
  assert.equal(reading.temperatureC, 9.2);
  assert.equal(nearestHourlyReading(null, NOW_MS), null);
  assert.equal(nearestHourlyReading({ time: [] }, NOW_MS), null);
});

test('discoverWeatherTargetsFromPartition only surfaces real fixtures with a real venue id and kickoff inside the relevant window', () => {
  const partition = { items: [
    { canonicalId: 'a', venueId: 'v1', date: new Date(NOW_MS + 3600_000).toISOString() },
    { canonicalId: 'b', venueId: 'v2', date: new Date(NOW_MS + 30 * 24 * 3600_000).toISOString() }, // far future -> excluded
    { canonicalId: 'c', date: new Date(NOW_MS).toISOString() }, // no venue -> excluded
    { canonicalId: 'd', venueId: 'v4' } // no date -> excluded
  ] };
  const targets = discoverWeatherTargetsFromPartition(partition, NOW_MS);
  assert.deepEqual(targets.map(item => item.fixtureId), ['a']);
});
