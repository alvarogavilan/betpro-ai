import test from 'node:test';
import assert from 'node:assert/strict';
import { getPrivateFixtureWeatherContext } from '../src/intelligence/private-fixture-weather-context.js';
import { ingestFixtureWeather } from '../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

test('reads back real weather already ingested by the real backfill lane', async () => {
  const env = { LIVE_KV: kv() };
  await ingestFixtureWeather(env, 4001, { temperatureC: 9.2, windKph: 12, precipitationMm: 0, mode: 'forecast', fetchedAt: '2026-09-02T12:00:00.000Z' }, { source: 'open-meteo' });
  const context = await getPrivateFixtureWeatherContext(env, 4001);
  assert.equal(context.available, true);
  assert.equal(context.fixtureId, 'api-football:fixture:4001');
  assert.equal(context.temperatureC, 9.2);
  assert.equal(context.windKph, 12);
  assert.equal(context.mode, 'forecast');
});

test('degrades honestly -- never throws, never fabricates -- when weather has not been backfilled yet', async () => {
  const env = { LIVE_KV: kv() };
  assert.deepEqual(await getPrivateFixtureWeatherContext(env, ''), { model: 'private-fixture-weather-context-v1', available: false, reason: 'FIXTURE_ID_REQUIRED' });
  const neverIngested = await getPrivateFixtureWeatherContext(env, 4002);
  assert.equal(neverIngested.available, false);
  assert.equal(neverIngested.reason, 'FIXTURE_NOT_YET_INGESTED');
});

test('a fixture with other ingested detail but no weather yet reports WEATHER_NOT_YET_AVAILABLE, not a false FIXTURE_NOT_YET_INGESTED', async () => {
  const { ingestFixtureEvents } = await import('../src/intelligence/private-football-warehouse.js');
  const env = { LIVE_KV: kv() };
  await ingestFixtureEvents(env, 4003, [{ type: 'Goal', detail: 'Normal Goal' }], { source: 'test' });
  const context = await getPrivateFixtureWeatherContext(env, 4003);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'WEATHER_NOT_YET_AVAILABLE');
});
