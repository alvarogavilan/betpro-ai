const test = require('node:test');
const assert = require('node:assert/strict');
const { stadiumContextKey, fetchVenueContext } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; src/intelligence/private-stadium-context.js (the
// module that actually curates and persists this data) is ESM. stadiumContextKey/fetchVenueContext
// intentionally re-derive that module's key format inline rather than importing it, so this proves
// they still agree on the wire format by seeding through the REAL upsert function and reading back
// through the CommonJS helper -- not by comparing the reimplementation against itself.
test('fetchVenueContext reads what the real private-stadium-context module writes', async () => {
  const stadiumContext = await import('../../src/intelligence/private-stadium-context.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const upserted = await stadiumContext.upsertPrivateStadiumContext(env, {
    venueId: '556',
    name: 'Estadio Hernando Siles',
    city: 'La Paz',
    country: 'Bolivia',
    elevationM: 3637
  });
  assert.equal(upserted.ok, true);

  const read = await fetchVenueContext(env, '556');
  assert.ok(read, 'expected a persisted venue context to be readable');
  assert.equal(read.venueId, 'api-football:venue:556');
  assert.equal(read.city, 'La Paz');
  assert.equal(read.physical.altitudeBand, 'VERY_HIGH');
  assert.equal(read.physical.elevationM, 3637);

  // Also accepts an already-prefixed id, matching venueId()'s own idempotency.
  const readPrefixed = await fetchVenueContext(env, 'api-football:venue:556');
  assert.deepEqual(readPrefixed, read);
});

test('stadiumContextKey matches the real module key format exactly', async () => {
  const stadiumContext = await import('../../src/intelligence/private-stadium-context.js');
  assert.equal(stadiumContextKey('556'), `private-stadium-context:v1:${encodeURIComponent(stadiumContext.venueId('556'))}`);
});

test('fetchVenueContext degrades safely without throwing', async () => {
  assert.equal(await fetchVenueContext({}, '556'), null, 'no LIVE_KV binding');
  assert.equal(await fetchVenueContext({ LIVE_KV: memoryKv() }, null), null, 'no venueId');
  assert.equal(await fetchVenueContext({ LIVE_KV: memoryKv() }, '556'), null, 'nothing persisted yet');
  const corrupt = memoryKv({ [stadiumContextKey('556')]: 'not-json' });
  assert.equal(await fetchVenueContext({ LIVE_KV: corrupt }, '556'), null, 'malformed JSON must not throw');
});
