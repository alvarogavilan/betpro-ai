const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchWeatherContext, fixtureDetailWarehouseKey } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; private-football-warehouse.js (which
// ingestFixtureWeather()/private-fixture-weather-backfill.js actually write through) is ESM.
// fetchWeatherContext reuses fixtureDetailWarehouseKey() exactly (the same fixture-detail key
// referee context already reads) rather than deriving a new key format, so this proves it reads
// what the real ingestFixtureWeather() writes -- seeded through the real function, not a
// reimplemented mock.
test('fetchWeatherContext reads what the real ingestFixtureWeather() writes', async () => {
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  await warehouse.ingestFixtureWeather(env, 800, { temperatureC: 14.5, windKph: 18, windDirectionDeg: 210, precipitationMm: 2.4, mode: 'forecast', observedAt: '2026-09-03T18:00:00Z' }, { source: 'open-meteo' });

  const weather = await fetchWeatherContext(env, 800);
  assert.ok(weather, 'expected a persisted weather context to be readable');
  assert.equal(weather.temperatureC, 14.5);
  assert.equal(weather.windKph, 18);
  assert.equal(weather.precipitationMm, 2.4);
  assert.equal(weather.mode, 'forecast');

  assert.equal(fixtureDetailWarehouseKey('800'), `private-football-warehouse:v1:${encodeURIComponent('fixture-detail')}:${encodeURIComponent('api-football:fixture:800')}`);
});

test('fetchWeatherContext degrades safely without throwing', async () => {
  assert.equal(await fetchWeatherContext({}, 800), null, 'no LIVE_KV binding');
  assert.equal(await fetchWeatherContext({ LIVE_KV: memoryKv() }, null), null, 'no fixture id');
  assert.equal(await fetchWeatherContext({ LIVE_KV: memoryKv() }, 800), null, 'nothing persisted yet');
  const corrupt = memoryKv({ [fixtureDetailWarehouseKey('800')]: 'not-json' });
  assert.equal(await fetchWeatherContext({ LIVE_KV: corrupt }, 800), null, 'malformed JSON must not throw');
  const emptyWeather = memoryKv({ [fixtureDetailWarehouseKey('800')]: JSON.stringify({ model: 'private-football-warehouse-v1', weather: {} }) });
  assert.equal(await fetchWeatherContext({ LIVE_KV: emptyWeather }, 800), null, 'an empty weather object must report as unavailable, never as an empty-but-real reading');
});
