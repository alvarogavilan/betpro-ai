const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CATALOG_CACHE_KEY,
  CATALOG_FRESH_TTL_MS,
  CATALOG_STALE_FALLBACK_TTL_MS,
  fetchBet365PrematchEvents
} = require('../src/ingestion/odds-api-io-bet365-adapter');

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); },
    values
  };
}

const nowMs = Date.parse('2026-07-15T10:00:00.000Z');
const catalogPayload = [{
  id:'bet365-event',
  date:'2026-07-15T18:00:00.000Z',
  home:'Alpha',
  away:'Beta',
  league:{ name:'Qualification' }
}];

test('reuses a fresh KV Bet365 catalog without another provider request', async () => {
  const kv = memoryKv();
  let requests = 0;
  const fetchImpl = async () => {
    requests++;
    return { ok:true, async json(){ return catalogPayload; } };
  };
  const env = { BETPRO_ODDS_API_IO_KEY:'secret', LIVE_KV:kv };

  const first = await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const second = await fetchBet365PrematchEvents(env, fetchImpl, nowMs + CATALOG_FRESH_TTL_MS - 1);

  assert.equal(requests, 1);
  assert.equal(first.length, 1);
  assert.deepEqual(second, first);
  assert.ok(kv.values.has(CATALOG_CACHE_KEY));
});

test('uses a bounded stale catalog only when the provider returns HTTP 429', async () => {
  const fetchedAt = new Date(nowMs - CATALOG_FRESH_TTL_MS - 1).toISOString();
  const kv = memoryKv({
    [CATALOG_CACHE_KEY]: JSON.stringify({
      fetchedAt,
      events:[{
        id:'bet365-event',
        startsAt:'2026-07-15T18:00:00.000Z',
        homeTeam:'Alpha',
        awayTeam:'Beta',
        competition:'Qualification',
        status:'scheduled'
      }]
    })
  });
  const env = { BETPRO_ODDS_API_IO_KEY:'secret', LIVE_KV:kv };
  const fetchImpl = async () => ({ ok:false, status:429, async json(){ return {}; } });

  const events = await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  assert.equal(events.length, 1);
  assert.equal(events[0].id, 'bet365-event');

  await assert.rejects(
    () => fetchBet365PrematchEvents(env, fetchImpl, nowMs + CATALOG_STALE_FALLBACK_TTL_MS + 1),
    /odds_api_io_http_429/
  );
});
