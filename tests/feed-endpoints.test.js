const test = require('node:test');
const assert = require('node:assert/strict');

class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; } }
async function loadWorker(){ return (await import('../worker.js')).default; }
function req(path, init={}) { return new Request(`https://betpro.test${path}`, { headers: { 'x-admin-token': 'test', ...(init.headers || {}) }, ...init }); }
async function body(res){ return res.json(); }

test('feed diagnostic endpoints are protected', async () => {
  const worker = await loadWorker();
  const res = await worker.fetch(new Request('https://betpro.test/api/feed/status'), { BETPRO_ADMIN_TOKEN: 'test' }, {});
  assert.equal(res.status, 403);
});

test('feed status is dry-run and exposes fixture default', async () => {
  const worker = await loadWorker();
  const data = await body(await worker.fetch(req('/api/feed/status'), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV() }, {}));
  assert.equal(data.dryRun, true);
  assert.equal(data.sourceDefault, 'fixture');
});

test('feed preview endpoint has no publication side effects and complete output', async () => {
  const worker = await loadWorker();
  let calls = 0;
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error('external fetch must not be called'); };
  try {
    const data = await body(await worker.fetch(req('/api/feed/preview', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV() }, {}));
    assert.equal(data.dryRun, true);
    assert.equal(data.source, 'fixture');
    assert.ok(data.bestPick);
    assert.ok(data.twitterPreview);
    assert.ok(data.telegramPreview);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = oldFetch; }
});

test('run-pipeline defaults to fixture and does not call X or Telegram publication', async () => {
  const worker = await loadWorker();
  let externalCalls = [];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { externalCalls.push(String(url)); throw new Error('no external side effects'); };
  try {
    const data = await body(await worker.fetch(req('/api/feed/run-pipeline', { method: 'POST', body: JSON.stringify({}) }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV(), TELEGRAM_BOT_TOKEN: 'x', X_OAUTH2_BEARER_TOKEN: 'x' }, {}));
    assert.equal(data.dryRun, true);
    assert.equal(data.source, 'fixture');
    assert.equal(externalCalls.some(u => u.includes('api.twitter.com') || u.includes('api.telegram.org')), false);
  } finally { globalThis.fetch = oldFetch; }
});

test('feed scheduler endpoints are protected and expose dry-run status', async () => {
  const worker = await loadWorker();
  const blocked = await worker.fetch(new Request('https://betpro.test/api/feed/scheduler/status'), { BETPRO_ADMIN_TOKEN: 'test' }, {});
  assert.equal(blocked.status, 403);
  const data = await body(await worker.fetch(req('/api/feed/scheduler/status'), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV(), BETPRO_CRON_ENABLED: 'true' }, {}));
  assert.equal(data.enabled, true);
  assert.equal(data.dryRunDefault, true);
});

test('feed scheduler manual run stays dry-run and persists metrics', async () => {
  const worker = await loadWorker();
  const kv = new MemoryKV();
  const data = await body(await worker.fetch(req('/api/feed/scheduler/run', { method: 'POST', body: JSON.stringify({ force: true, source: 'fixture' }) }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: kv }, {}));
  assert.equal(data.skipped, false);
  assert.equal(data.dryRun, true);
  assert.equal(data.metrics.opportunitiesAccepted, 3);
  const status = await body(await worker.fetch(req('/api/feed/scheduler/status'), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: kv }, {}));
  assert.equal(status.metrics.bestPickId, data.metrics.bestPickId);
});

test('provider endpoints are protected by admin token', async () => {
  const worker = await loadWorker();
  const res = await worker.fetch(new Request('https://betpro.test/api/providers/status'), { BETPRO_ADMIN_TOKEN: 'test' }, {});
  assert.equal(res.status, 403);
});

test('providers test defaults to fixture and blocks remote without confirmation', async () => {
  const worker = await loadWorker();
  let calls = 0;
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error('remote blocked'); };
  try {
    const fixture = await body(await worker.fetch(req('/api/providers/test', { method: 'POST', body: JSON.stringify({}) }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV() }, {}));
    assert.equal(fixture.dryRun, true);
    assert.equal(fixture.selectedProvider, 'fixture');
    const blocked = await body(await worker.fetch(req('/api/providers/test', { method: 'POST', body: JSON.stringify({ provider: 'generic' }) }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV(), BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://generic.test' }, {}));
    assert.equal(blocked.ok, false);
    assert.equal(blocked.metrics.providerError, 'REMOTE_NOT_CONFIRMED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = oldFetch; }
});

test('providers run-dry confirms no external publication effects', async () => {
  const worker = await loadWorker();
  const data = await body(await worker.fetch(req('/api/providers/run-dry', { method: 'POST', body: JSON.stringify({}) }), { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: new MemoryKV(), TELEGRAM_BOT_TOKEN: 'x', X_OAUTH2_BEARER_TOKEN: 'x' }, {}));
  assert.deepEqual(data.externalEffects, { xPublished: false, telegramSent: false, betPlaced: false, paymentExecuted: false });
});
