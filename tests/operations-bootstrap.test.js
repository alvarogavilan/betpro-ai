const test = require('node:test');
const assert = require('node:assert/strict');
const bootstrap = require('../src/operations/bootstrap-service');

class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } }
async function loadWorker(){ return (await import('../worker.js')).default; }
function req(path, init={}) { return new Request(`https://betpro.test${path}`, { headers: { 'x-admin-token': 'test', ...(init.headers || {}) }, ...init }); }
async function json(res){ return res.json(); }
function env(extra={}){ return { BETPRO_ADMIN_TOKEN:'test', ...extra }; }

function assertSafe(report){
  assert.equal(report.dryRun, true);
  assert.deepEqual(report.externalEffects, bootstrap.EXTERNAL_EFFECTS);
  assert.equal(JSON.stringify(report).includes('super-secret'), false);
  assert.doesNotThrow(() => JSON.stringify(report));
  assert.equal(report.configuration.adminToken.value, '[REDACTED]');
}

test('bootstrap status requires admin token and reports registered routes', async () => {
  const worker = await loadWorker();
  const bad = await worker.fetch(new Request('https://betpro.test/api/operations/bootstrap-status', { headers:{ 'x-admin-token':'wrong' } }), env(), {});
  assert.equal(bad.status, 403);
  const data = await json(await worker.fetch(req('/api/operations/bootstrap-status'), env({ LIVE_KV:new MemoryKV() }), {}));
  assert.equal(data.configuration.liveKv.available, true);
  assert.equal(data.configuration.adminToken.present, true);
  assert.equal(data.routes.missing.length, 0);
  assert.ok(data.routes.registered.includes('/api/operations/bootstrap-fixture'));
  assert.equal(data.configuration.node.required, '>=22.0.0');
  assert.deepEqual(data.externalEffects, bootstrap.EXTERNAL_EFFECTS);
});

test('bootstrap fixture without KV is safe, ready, and warns about volatile audit', async () => {
  const report = await bootstrap.bootstrapFixture({ env: env({ BETPRO_ADMIN_TOKEN:'super-secret' }), body:{} });
  assertSafe(report);
  assert.equal(report.ready, true);
  assert.equal(report.audit.kvWritten, false);
  assert.ok(report.warnings.includes('KV_UNAVAILABLE_AUDIT_VOLATILE'));
  assert.equal(report.execution.source, 'fixture');
  assert.equal(report.execution.stages.normalization, true);
  assert.equal(report.execution.stages.deduplication, true);
  assert.equal(report.execution.stages.scoring, true);
  assert.equal(report.execution.stages.clvKelly, true);
  assert.equal(report.execution.stages.ranking, true);
});

test('bootstrap fixture with KV persists audit', async () => {
  const kv = new MemoryKV();
  const report = await bootstrap.bootstrapFixture({ env: env({ LIVE_KV:kv }), body:{} });
  assertSafe(report);
  assert.equal(report.audit.kvWritten, true);
  assert.ok(await kv.get('operations:bootstrap:last'));
});

test('bootstrap supports fixture variants: valid, no opportunities, blocked and dedupe', async () => {
  const valid = await bootstrap.bootstrapFixture({ env:env(), body:{} });
  assert.ok(valid.bestPick);
  assert.ok(valid.previews.x);
  assert.ok(valid.previews.telegram);
  assert.equal(valid.metrics.duplicates, 1);

  const empty = await bootstrap.bootstrapFixture({ env:env(), body:{ fixtureVariant:'empty' } });
  assert.equal(empty.ready, false);
  assert.ok(empty.blockers.includes('NO_VALID_OPPORTUNITIES'));
  assert.ok(empty.blockers.includes('NO_BEST_PICK'));

  const blocked = await bootstrap.bootstrapFixture({ env:env(), body:{ fixtureVariant:'blocked' } });
  assert.equal(blocked.ready, false);
  assert.ok(blocked.blockers.includes('ALL_PICKS_BLOCKED'));

  const dedupe = await bootstrap.bootstrapFixture({ env:env(), body:{ fixtureVariant:'dedupe' } });
  assert.equal(dedupe.metrics.duplicates, 1);
});

test('bootstrap endpoint forces fixture and forbids remote provider while avoiding external calls', async () => {
  const worker = await loadWorker();
  let calls = 0;
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error('no remote calls'); };
  try {
    const data = await json(await worker.fetch(req('/api/operations/bootstrap-fixture', { method:'POST', body:JSON.stringify({ source:'remote', provider:'generic', publish:true, telegramSend:true }) }), env({ LIVE_KV:new MemoryKV(), BETPRO_FEED_PROVIDER_URL:'https://generic.test', TELEGRAM_BOT_TOKEN:'x', TELEGRAM_CHAT_ID:'x' }), {}));
    assertSafe(data);
    assert.equal(data.execution.source, 'fixture');
    assert.ok(data.blockers.includes('REMOTE_PROVIDER_FORBIDDEN_IN_BOOTSTRAP'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = oldFetch; }
});
