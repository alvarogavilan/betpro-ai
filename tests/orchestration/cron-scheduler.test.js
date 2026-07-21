const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const scheduler = require('../../src/orchestration/cron-scheduler');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(k){ return this.map.get(k) || null; }
  async put(k,v){ this.map.set(k,v); }
  async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; }
}

function env(extra = {}) { return { LIVE_KV: new MemoryKV(), BETPRO_CRON_ENABLED: 'true', ...extra }; }

test('cron scheduler is disabled unless explicitly enabled or forced', async () => {
  const result = await scheduler.runCronScheduler({ env: { LIVE_KV: new MemoryKV() }, controller: { cron: '*/15 * * * *' } });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'scheduler_disabled');
  assert.equal(result.dryRun, true);
});

test('cron source selection recognizes key-based real providers without a legacy URL', () => {
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'}), 'remote');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'the-odds-api',BETPRO_THE_ODDS_API_KEY:'configured'}), 'remote');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_ODDS_API_IO_KEY:'configured'}), 'remote');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'generic',BETPRO_FEED_PROVIDER_URL:'https://provider.test/feed'}), 'remote');
});

test('cron source selection fails closed when the feed is disabled or unconfigured', () => {
  assert.equal(scheduler.remoteProviderConfigured({BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'}), false);
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'false',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'}), 'fixture');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football'}), 'fixture');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'generic'}), 'fixture');
  assert.equal(scheduler.sourceFor({BETPRO_FEED_PROVIDER_ENABLED:'true'}, {source:'fixture'}), 'fixture');
});

test('cron scheduler runs the full dry-run feed to pick pipeline and persists state metrics and audit', async () => {
  const e = env();
  const result = await scheduler.runCronScheduler({ env: e, controller: { cron: '*/15 * * * *' } });
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.metrics.opportunitiesAccepted, 3);
  assert.equal(result.metrics.bestPickId, 'INGEST-fx-1001-match_winner-Real-Madrid-FixtureBook');
  const status = await scheduler.schedulerStatus(e);
  assert.equal(status.enabled, true);
  assert.equal(status.dryRunDefault, true);
  assert.equal(status.metrics.bestPickId, result.metrics.bestPickId);
  assert.equal(status.state.deduplication.fingerprint, result.changes.hasChanges ? status.state.snapshot.fingerprint : status.state.deduplication.fingerprint);
  assert.equal(status.auditLast.type, 'scheduler_completed');
});

test('public cron status reveals readiness counts but never candidate identity or raw provider errors', async () => {
  const e=env({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'});
  await e.LIVE_KV.put(scheduler.STATE_KEY,JSON.stringify({status:'completed_with_provider_error',source:'remote',dryRun:true,finishedAt:'2026-07-21T00:29:00.000Z',metrics:{eventsReceived:8,opportunitiesAccepted:4,opportunitiesRejected:12,picksReadyForReview:1,bestPickId:'private-event:market:selection',providerError:'api_football_error_Too many requests per minute token=do-not-expose'}}));
  await e.LIVE_KV.put(scheduler.METRICS_KEY,JSON.stringify({eventsReceived:8,opportunitiesAccepted:4,opportunitiesRejected:12,picksReadyForReview:1,bestPickId:'private-event:market:selection',providerError:'api_football_error_Too many requests per minute token=do-not-expose'}));
  const status=await scheduler.schedulerPublicStatus(e,{nowMs:Date.parse('2026-07-21T00:30:00.000Z')});
  assert.equal(status.scheduler.enabled,true);
  assert.equal(status.scheduler.remoteProviderConfigured,true);
  assert.equal(status.scheduler.source,'remote');
  assert.equal(status.scheduler.fresh,true);
  assert.equal(status.metrics.eventsReceived,8);
  assert.equal(status.metrics.picksReadyForReview,1);
  assert.equal(status.metrics.bestPickPresent,true);
  assert.equal(status.metrics.providerError,'RATE_LIMITED');
  assert.equal(status.safety.candidateDetailsExposed,false);
  assert.equal(status.safety.externalEffectsExecuted,false);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/private-event|market:selection|do-not-expose|token=/);
  assert.equal(Object.hasOwn(status.metrics,'bestPickId'),false);
});

test('public provider errors are reduced to stable safe categories',()=>{
  assert.equal(scheduler.publicProviderError('HTTP 401 unauthorized'),'AUTH_ERROR');
  assert.equal(scheduler.publicProviderError('daily budget exhausted'),'BUDGET_EXHAUSTED');
  assert.equal(scheduler.publicProviderError('invalid json'),'INVALID_RESPONSE');
  assert.equal(scheduler.publicProviderError('empty response'),'EMPTY_RESPONSE');
  assert.equal(scheduler.publicProviderError('socket exploded'),'PROVIDER_ERROR');
  assert.equal(scheduler.publicProviderError(null),null);
});

test('public pick status route is GET-only and isolated from publication routes',()=>{
  const router=fs.readFileSync('src/runtime/worker-router.js','utf8');
  const route=router.indexOf("p === '/api/operations/pick-status'");
  assert.ok(route>=0);
  const excerpt=router.slice(route,route+320);
  assert.match(excerpt,/request\.method==='GET'/);
  assert.match(excerpt,/method_not_allowed/);
  assert.match(excerpt,/schedulerPublicStatus/);
  assert.doesNotMatch(excerpt,/deliver|publish|send|telegram/i);
});

test('cron scheduler detects unchanged runs for deduplication', async () => {
  const e = env();
  await scheduler.runCronScheduler({ env: e });
  const second = await scheduler.runCronScheduler({ env: e });
  assert.equal(second.skipped, false);
  assert.equal(second.changes.hasChanges, false);
  const status = await scheduler.schedulerStatus(e);
  assert.equal(status.state.deduplication.skippedUnchanged, true);
  assert.equal(status.auditLast.type, 'scheduler_unchanged');
});

test('detectChanges reports new events and changed odds', () => {
  const previous = { eventIds: ['a'], oddsByKey: { 'a|m|s|b': { odd: 1.8, fingerprint: 'old' } }, fingerprint: 'oldroot' };
  const current = { eventIds: ['a', 'b'], oddsByKey: { 'a|m|s|b': { odd: 1.9, fingerprint: 'new' }, 'b|m|s|b': { odd: 2.1, fingerprint: 'b' } }, fingerprint: 'newroot' };
  const changes = scheduler.detectChanges(previous, current);
  assert.deepEqual(changes.newEvents, ['b']);
  assert.equal(changes.changedOdds.length, 1);
  assert.equal(changes.hasChanges, true);
});

test('active lock prevents overlapping cron executions', async () => {
  const e = env();
  await e.LIVE_KV.put('scheduler:lock:v1', JSON.stringify({ runId: 'already-running', expiresAt: new Date(Date.now() + 60_000).toISOString() }));
  const result = await scheduler.runCronScheduler({ env: e });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'lock_active');
  assert.equal(result.lockOwner, 'already-running');
});