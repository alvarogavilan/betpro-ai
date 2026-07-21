const test = require('node:test');
const assert = require('node:assert/strict');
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