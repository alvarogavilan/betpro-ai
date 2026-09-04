const test = require('node:test');
const assert = require('node:assert/strict');
const readiness = require('../src/operations/readiness-service');

class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; } }
const env = (extra={}) => ({ BETPRO_ADMIN_TOKEN:'test', LIVE_KV:new MemoryKV(), ...extra });
// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the bookmaker here must be a real
// Bet365 identity -- buildMarketConsensus's first loop silently discards any non-Bet365 row before
// it ever reaches the downstream checks (incomplete market, duplicates, exploratory-only market,
// explicit block) these fixtures exist to exercise. A placeholder name like 'Book' would vanish
// before reaching any of that, always resolving to NO_VALID_OPPORTUNITIES regardless of what the
// test is actually trying to isolate. Verified empirically.
function futureFeed(extra={}){ const t=new Date(Date.now()+86400000).toISOString(); return { source:'generic', fetchedAt:new Date().toISOString(), events:[{ id:'e1', sport:'football', competition:'Liga', startsAt:t, homeTeam:'A', awayTeam:'B', status:'scheduled', odds:[{ market:'match_winner', selection:'A', decimalOdd:2.1, bookmaker:'Bet365', timestamp:new Date().toISOString(), modelProbabilityPct:58, expectedValue:8, expectedEdge:6, confidence:80, dataQuality:85, risk:25 }, ...(extra.odds||[]) ] }] }; }
function fetchJson(data){ return async () => ({ ok:true, json: async () => data }); }

async function loadWorker(){ return (await import('../worker.js')).default; }
function req(path, init={}) { return new Request(`https://betpro.test${path}`, { headers: { 'x-admin-token': 'test', ...(init.headers || {}) }, ...init }); }
async function body(res){ return res.json(); }

test('readiness fixture is ready with best pick, previews, audit and no external effects', async () => {
  const report = await readiness.buildReadinessReport({ env: env(), body:{} });
  assert.equal(report.ready, true);
  assert.equal(report.dryRun, true);
  assert.ok(report.bestPick);
  assert.equal(report.prematchMarketCandidates.length, report.ranking.picksGenerated);
  assert.ok(report.previews.x);
  assert.ok(report.previews.telegram);
  assert.deepEqual(report.externalEffects, readiness.EXTERNAL_EFFECTS);
  for (const key of ['providerStatus','schedulerStatus','kvStatus','xStatus','telegramStatus','adminStatus','dryRunStatus']) assert.ok(Object.hasOwn(report, key), key);
  assert.equal(report.providerStatus.credentials.every(item => Object.hasOwn(item, 'present') && !Object.hasOwn(item, 'value')), true);
  assert.equal(report.audit.kvWritten, true);
  assert.doesNotThrow(() => JSON.stringify(report));
});

// Issue #837: a production BETPRO_PROVIDER_<ID>_PRIORITY override must be verifiable with a
// zero-provider-cost call -- this asserts priority/fallbackProviderIds are visible in the
// readiness report's provider status without ever needing a real remote provider attempt.
test('readiness exposes provider priority overrides with zero remote provider calls', async () => {
  const report = await readiness.buildReadinessReport({
    env: env({ BETPRO_PROVIDER_API_FOOTBALL_PRIORITY:'20', BETPRO_FEED_PROVIDER_ENABLED:'true' }),
    body:{}
  });
  const apiFootball = report.providerStatus.providers.find(p => p.providerId === 'api-football');
  assert.equal(apiFootball.priority, 20);
  assert.deepEqual(apiFootball.fallbackProviderIds, ['the-odds-api','generic']);
});

test('readiness blocks Cloudflare launch without persistent KV binding', async () => {
  const report = await readiness.buildReadinessReport({ env: { BETPRO_ADMIN_TOKEN:'test' }, body:{} });
  assert.equal(report.ready, false);
  assert.ok(report.blockers.includes('KV_BINDING_MISSING'));
  assert.equal(report.kvStatus.configured, false);
  assert.equal(report.audit.kvWritten, false);
});

test('remote is blocked without explicit confirmation', async () => {
  let calls=0;
  const report = await readiness.buildReadinessReport({ env: env({ BETPRO_FEED_PROVIDER_ENABLED:'true', BETPRO_FEED_PROVIDER_URL:'https://generic.test' }), body:{ provider:'generic' }, fetchImpl: async()=>{ calls++; } });
  assert.equal(calls, 0);
  assert.equal(report.ready, false);
  assert.ok(report.blockers.includes('REMOTE_NOT_CONFIRMED'));
});

test('remote without credentials is blocked and secret values are omitted', async () => {
  const report = await readiness.buildReadinessReport({ env: env({ BETPRO_FEED_PROVIDER_ENABLED:'true' }), body:{ provider:'generic', confirmRemote:true } });
  assert.equal(report.ready, false);
  assert.ok(report.blockers.includes('PROVIDER_CREDENTIALS_MISSING'));
  assert.equal(JSON.stringify(report).includes('dummy'), false);
  assert.equal(JSON.stringify(report).includes('[REDACTED]'), false);
});

test('primary provider healthy blocks remote run without three complete bookmakers', async () => {
  const report = await readiness.buildReadinessReport({ env: env({ BETPRO_FEED_PROVIDER_ENABLED:'true', BETPRO_FEED_PROVIDER_URL:'https://generic.test' }), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson(futureFeed()) });
  assert.equal(report.ready, false);
  assert.equal(report.provider.selected, 'generic');
  assert.ok(report.blockers.includes('ALL_PICKS_BLOCKED'));
  assert.ok(report.metrics.blockedInsufficientBookmakers > 0 || report.metrics.blockedIncompleteMarket > 0);
});

test('readiness fails closed when the requested primary provider fails', async () => {
  let primaryCalls=0;
  const report = await readiness.buildReadinessReport({
    env: env({ BETPRO_FEED_PROVIDER_ENABLED:'true', BETPRO_THE_ODDS_API_KEY:'k', BETPRO_API_FOOTBALL_KEY:'k', BETPRO_API_FOOTBALL_URL:'https://api-football.test' }),
    body:{ provider:'the-odds-api', confirmRemote:true },
    fetchImpl: async input=>{
      const url=new URL(input);
      if(url.hostname==='api.the-odds-api.com'){
        primaryCalls++;
        throw new Error('provider_http_500');
      }
      throw new Error(`unexpected_provider_${url.hostname}`);
    }
  });
  assert.ok(primaryCalls > 0);
  assert.equal(report.ready, false);
  assert.equal(report.provider.requested, 'the-odds-api');
  // #1177/#1178: once a configured fallback is actually attempted, fallbackUsed stays
  // monotonic even when every provider ultimately fails. Readiness must still fail closed.
  assert.equal(report.provider.fallbackUsed, true);
  assert.ok(Array.isArray(report.blockers) && report.blockers.length > 0);
  assert.equal(report.bestPick ?? null, null);
  assert.deepEqual(report.externalEffects, readiness.EXTERNAL_EFFECTS);
});

test('all providers fail, empty, stale, duplicate, no valid and blocked cases produce blockers', async () => {
  const base = { BETPRO_FEED_PROVIDER_ENABLED:'true', BETPRO_FEED_PROVIDER_URL:'https://generic.test' };
  const empty = await readiness.buildReadinessReport({ env: env(base), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson({ source:'generic', events:[] }) });
  assert.ok(empty.blockers.includes('ALL_PROVIDERS_FAILED'));
  // Issue #837: a provider-level all-or-nothing freshness gate used to discard this entire
  // valid HTTP response (real fixture included) as ALL_PROVIDERS_FAILED. The fixture must now
  // survive so the correct, existing per-quote freshness gate in buildMarketConsensus() can
  // reject it -- surfacing as no valid opportunities / no best pick, not a provider failure.
  const staleFeed = futureFeed(); staleFeed.events[0].odds[0].timestamp = new Date(Date.now()-3600_000).toISOString();
  const stale = await readiness.buildReadinessReport({ env: env({ ...base, BETPRO_PROVIDER_FRESHNESS_SECONDS:'1' }), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson(staleFeed) });
  assert.equal(stale.blockers.includes('ALL_PROVIDERS_FAILED'), false, 'a valid HTTP response with a real fixture must not be reported as a provider failure');
  assert.ok(stale.blockers.includes('NO_VALID_OPPORTUNITIES'));
  assert.equal(stale.bestPick ?? null, null);
  const dup = await readiness.buildReadinessReport({ env: env(base), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson(futureFeed({ odds:[{ market:'match_winner', selection:'A', decimalOdd:2.1, bookmaker:'Bet365', timestamp:new Date().toISOString() }] })) });
  assert.equal(dup.deduplication.duplicates, 1);
  const invalid = futureFeed(); invalid.events[0].odds[0].market='unknown';
  const noValid = await readiness.buildReadinessReport({ env: env(base), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson(invalid) });
  assert.ok(noValid.blockers.includes('NO_VALID_OPPORTUNITIES'));
  const blockedFeed = futureFeed(); blockedFeed.events[0].odds[0].ruleStatus='BLOCKED';
  const blocked = await readiness.buildReadinessReport({ env: env(base), body:{ provider:'generic', confirmRemote:true }, fetchImpl: fetchJson(blockedFeed) });
  assert.ok(blocked.blockers.includes('ALL_PICKS_BLOCKED'));
});

test('readiness endpoints are admin protected and suppress publication parameters', async () => {
  const worker = await loadWorker();
  const denied = await worker.fetch(new Request('https://betpro.test/api/operations/readiness'), { BETPRO_ADMIN_TOKEN:'test' }, {});
  assert.equal(denied.status, 403);
  const status = await body(await worker.fetch(req('/api/operations/readiness'), env(), {}));
  assert.equal(status.dryRun, true);
  for (const key of ['ready','blockers','warnings','providerStatus','schedulerStatus','kvStatus','xStatus','telegramStatus','adminStatus','dryRunStatus','externalEffects']) assert.ok(Object.hasOwn(status, key), key);
  const run = await body(await worker.fetch(req('/api/operations/readiness/run', { method:'POST', body:JSON.stringify({ publish:true, telegramSend:true }) }), env({ TELEGRAM_BOT_TOKEN:'dummy', TELEGRAM_CHAT_ID:'chat' }), {}));
  assert.equal(run.dryRun, true);
  assert.deepEqual(run.externalEffects, readiness.EXTERNAL_EFFECTS);
  assert.equal(JSON.stringify(run).includes('dummy'), false);
  assert.equal(JSON.stringify(run).includes('[REDACTED]'), false);
});

test('browser readiness bridge is admin protected and always dry-run', async () => {
  const worker = await loadWorker();
  const denied = await worker.fetch(new Request('https://betpro.test/live/readiness'), env(), {});
  assert.equal(denied.status, 403);
  const run = await body(await worker.fetch(new Request('https://betpro.test/live/readiness?token=test'), env(), {}));
  assert.equal(run.dryRun, true);
  assert.deepEqual(run.externalEffects, readiness.EXTERNAL_EFFECTS);
});

test('readiness environment metadata is safe when process is unavailable in Workers runtime', () => {
  const { runtimeEnvironment } = require('../src/operations/readiness-service');
  const originalProcess = globalThis.process;
  try {
    globalThis.process = undefined;
    assert.deepEqual(runtimeEnvironment(), { runtime: 'cloudflare-worker', node: 'unavailable' });
  } finally {
    globalThis.process = originalProcess;
  }
});