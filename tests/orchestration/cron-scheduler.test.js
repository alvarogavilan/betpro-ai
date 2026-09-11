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
function emptyPipeline(options={}) { return { ok:true, source:options.source, eventsReceived:0, opportunitiesAccepted:0, opportunitiesRejected:0, picks:[], bestPick:null, metrics:{providerError:null} }; }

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

test('configured internal cron authorizes exactly the selected remote provider execution', async () => {
  const calls=[];
  const e=env({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'});
  const result=await scheduler.runCronScheduler({
    env:e,
    nowMs:Date.parse('2026-07-21T18:00:00.000Z'),
    pipelineRunner:async options=>{calls.push(options);return emptyPipeline(options);}
  });
  assert.equal(result.skipped,false);
  assert.equal(calls.length,1);
  assert.equal(calls[0].source,'remote');
  assert.equal(calls[0].allowRemote,true);
  assert.equal(scheduler.remoteExecutionAuthorized(e,'remote'),true);
});

test('fixture and unconfigured remote execution remain fail closed', async () => {
  const calls=[];
  await scheduler.runCronScheduler({
    env:env(),
    nowMs:Date.parse('2026-07-21T18:00:00.000Z'),
    pipelineRunner:async options=>{calls.push(options);return emptyPipeline(options);}
  });
  assert.equal(calls[0].source,'fixture');
  assert.equal(calls[0].allowRemote,false);
  assert.equal(scheduler.remoteExecutionAuthorized({BETPRO_FEED_PROVIDER_ENABLED:'true'},'remote'),false);
  assert.equal(scheduler.remoteExecutionAuthorized({BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'configured'},'fixture'),false);
});

test('adaptive cadence reserves provider capacity for Madrid football hours', () => {
  const noCandidate={metrics:{picksReadyForReview:0,bestPickId:null}};
  assert.equal(scheduler.cadenceIntervalMinutes({},noCandidate,Date.parse('2026-07-21T01:00:00.000Z')),120,'03:00 Madrid uses overnight cadence');
  assert.equal(scheduler.cadenceIntervalMinutes({},noCandidate,Date.parse('2026-07-21T11:00:00.000Z')),60,'13:00 Madrid uses daytime cadence');
  assert.equal(scheduler.cadenceIntervalMinutes({},noCandidate,Date.parse('2026-07-21T18:00:00.000Z')),15,'20:00 Madrid uses peak cadence');
});

test('candidate activity keeps 15-minute follow-up at any Madrid hour', () => {
  const candidate={metrics:{picksReadyForReview:1,bestPickId:'private-id'}};
  const cadence=scheduler.scanCadence({},candidate,Date.parse('2026-07-21T01:00:00.000Z'));
  assert.equal(cadence.intervalMinutes,15);
  assert.equal(cadence.mode,'candidate_follow_up');
});

test('default cadence spends at most forty remote scan slots per Madrid day without a candidate', () => {
  const config=scheduler.cadenceConfig({});
  const overnightHours=24-config.peakEndHour+config.dayStartHour;
  const dayHours=config.peakStartHour-config.dayStartHour;
  const peakHours=config.peakEndHour-config.peakStartHour;
  const slots=(overnightHours*60/config.overnightIntervalMinutes)+(dayHours*60/config.dayIntervalMinutes)+(peakHours*60/config.peakIntervalMinutes);
  assert.equal(slots,40);
  assert.ok(slots<50,'default cadence must preserve capacity below the default provider daily budget');
});

test('scan cadence exposes deterministic next eligible time', () => {
  const state={finishedAt:'2026-07-21T11:00:00.000Z',metrics:{picksReadyForReview:0,bestPickId:null}};
  const early=scheduler.scanCadence({},state,Date.parse('2026-07-21T11:30:00.000Z'));
  assert.equal(early.intervalMinutes,60);
  assert.equal(early.nextEligibleAt,'2026-07-21T12:00:00.000Z');
  assert.equal(early.due,false);
  const due=scheduler.scanCadence({},state,Date.parse('2026-07-21T12:00:00.000Z'));
  assert.equal(due.due,true);
});

test('cron scheduler runs the full dry-run feed to pick pipeline and persists state metrics and audit', async () => {
  const e = env();
  const result = await scheduler.runCronScheduler({ env: e, controller: { cron: '*/15 * * * *' }, nowMs:Date.parse('2026-07-21T18:00:00.000Z') });
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.metrics.opportunitiesAccepted, 3);
  // P0 2026-09-11: fx-1001's match_winner opportunity outranks its total_goals_over_2_5
  // alternative, but match_winner is ANALYSIS_ONLY for delivery -- selectBestPerFixture() now
  // falls through to the real, valid, non-ANALYSIS_ONLY alternative instead. See
  // pick-pipeline-orchestrator.test.js for the dedicated fallback tests.
  assert.equal(result.metrics.bestPickId, 'INGEST-fx-1001-total_goals-full_match-0--Over-2-5-FixtureBook');
  assert.equal(result.cadence.intervalMinutes,15);
  assert.equal(result.cadence.mode,'candidate_follow_up');
  const status = await scheduler.schedulerStatus(e);
  assert.equal(status.enabled, true);
  assert.equal(status.dryRunDefault, true);
  assert.equal(status.metrics.bestPickId, result.metrics.bestPickId);
  assert.equal(status.state.deduplication.fingerprint, result.changes.hasChanges ? status.state.snapshot.fingerprint : status.state.deduplication.fingerprint);
  assert.equal(status.auditLast.type, 'scheduler_completed');
});

test('cron scheduler skips a non-due remote scan without consuming the pipeline', async () => {
  const e=env();
  await e.LIVE_KV.put(scheduler.STATE_KEY,JSON.stringify({
    status:'completed',source:'remote',finishedAt:'2026-07-21T11:00:00.000Z',
    metrics:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,picksReadyForReview:0,bestPickId:null,providerError:null},
    snapshot:{eventIds:[],oddsByKey:{},fingerprint:'previous'}
  }));
  const result=await scheduler.runCronScheduler({env:e,controller:{cron:'*/15 * * * *'},nowMs:Date.parse('2026-07-21T11:15:00.000Z')});
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'adaptive_cadence');
  assert.equal(result.cadence.intervalMinutes,60);
  const status=await scheduler.schedulerStatus(e);
  assert.equal(status.state.finishedAt,'2026-07-21T11:00:00.000Z');
  assert.equal(status.auditLast.type,'scheduler_cadence_skipped');
});

test('forced diagnostics bypass adaptive cadence without changing configured intervals', async () => {
  const e=env();
  await scheduler.runCronScheduler({env:e,nowMs:Date.parse('2026-07-21T11:00:00.000Z')});
  const forced=await scheduler.runCronScheduler({env:e,force:true,nowMs:Date.parse('2026-07-21T11:01:00.000Z')});
  assert.equal(forced.skipped,false);
  assert.equal(forced.cadence.intervalMinutes,15,'fixture candidate keeps rapid follow-up after a forced run');
});

// Real production evidence (2026-08-06): the hourly PREMATCH_CRON ('7 * * * *') completed
// successfully every time, but half its ticks still finished with reason:'adaptive_cadence',
// eventsReceived=0 and every provider NOT_ATTEMPTED -- the real cron fires hourly, but the
// overnight cadence (120 minutes, see 'adaptive cadence reserves provider capacity' above) only
// lets one tick out of every two actually reach the pipeline. BETPRO_PREMATCH_CRON_AUTHORITATIVE
// (set only by prematchRuntimeEnv() for this specific trigger) fixes exactly that gate.
function overnightPreviousState(finishedAt) {
  return { status:'completed', source:'remote', finishedAt, metrics:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,picksReadyForReview:0,bestPickId:null,providerError:null}, snapshot:{eventIds:[],oddsByKey:{},fingerprint:'previous'} };
}
test('BETPRO_PREMATCH_CRON_AUTHORITATIVE runs the real pipeline even when the overnight cadence is not yet due', async () => {
  const e=env({BETPRO_PREMATCH_CRON_AUTHORITATIVE:'true'});
  await e.LIVE_KV.put(scheduler.STATE_KEY,JSON.stringify(overnightPreviousState('2026-07-21T01:00:00.000Z')));
  const calls=[];
  const result=await scheduler.runCronScheduler({
    env:e,controller:{cron:'7 * * * *'},nowMs:Date.parse('2026-07-21T02:00:00.000Z'),
    pipelineRunner:async options=>{calls.push(options);return emptyPipeline(options);}
  });
  assert.equal(result.cadence.mode,'overnight');
  assert.equal(result.cadence.due,false,'precondition: only 60 of the required 120 overnight minutes have passed');
  assert.equal(result.skipped,false,'the authoritative PREMATCH tick must run despite the cadence not being due');
  assert.equal(calls.length,1,'the pipeline must actually be invoked, not short-circuited');
});
test('a PREMATCH_CRON authoritative cycle can never finish as adaptive_cadence', async () => {
  const e=env({BETPRO_PREMATCH_CRON_AUTHORITATIVE:'true'});
  await e.LIVE_KV.put(scheduler.STATE_KEY,JSON.stringify(overnightPreviousState('2026-07-21T01:00:00.000Z')));
  const result=await scheduler.runCronScheduler({env:e,controller:{cron:'7 * * * *'},nowMs:Date.parse('2026-07-21T02:00:00.000Z')});
  assert.notEqual(result.reason,'adaptive_cadence');
});
test('BETPRO_PREMATCH_CRON_AUTHORITATIVE does not bypass a real active lock', async () => {
  const e=env({BETPRO_PREMATCH_CRON_AUTHORITATIVE:'true'});
  await scheduler.acquireLock(e,'other-owner-run',Date.parse('2026-07-21T02:00:00.000Z'));
  const result=await scheduler.runCronScheduler({env:e,controller:{cron:'7 * * * *'},nowMs:Date.parse('2026-07-21T02:00:01.000Z')});
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'lock_active');
  assert.equal(result.lockOwner,'other-owner-run');
});
test('BETPRO_PREMATCH_CRON_AUTHORITATIVE still surfaces a real provider rate limit instead of masking it', async () => {
  const e=env({BETPRO_PREMATCH_CRON_AUTHORITATIVE:'true'});
  await e.LIVE_KV.put(scheduler.STATE_KEY,JSON.stringify(overnightPreviousState('2026-07-21T01:00:00.000Z')));
  const result=await scheduler.runCronScheduler({
    env:e,controller:{cron:'7 * * * *'},nowMs:Date.parse('2026-07-21T02:00:00.000Z'),
    pipelineRunner:async options=>({ok:false,source:options.source,eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,picks:[],bestPick:null,metrics:{providerError:'Too many requests per minute'}})
  });
  assert.equal(result.skipped,false,'the tick still ran -- the rate limit is a real result, not a skip');
  assert.equal(result.ok,false);
  assert.equal(result.metrics.providerError,'Too many requests per minute');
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
  assert.equal(status.scheduler.cadence.mode,'candidate_follow_up');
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
  const router=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  const route=router.indexOf("p === '/api/operations/pick-status'");
  assert.ok(route>=0);
  const excerpt=router.slice(route,route+320);
  assert.match(excerpt,/request\.method==='GET'/);
  assert.match(excerpt,/method_not_allowed/);
  assert.match(excerpt,/publicPickStatus/);
  assert.doesNotMatch(excerpt,/deliver|publish|send|telegram/i);
});

test('forced scans remain observable even when the payload is unchanged', async () => {
  const e = env();
  await scheduler.runCronScheduler({ env: e, nowMs:Date.parse('2026-07-21T18:00:00.000Z') });
  const second = await scheduler.runCronScheduler({ env: e, force:true, nowMs:Date.parse('2026-07-21T18:01:00.000Z') });
  assert.equal(second.skipped, false);
  assert.equal(second.changes.hasChanges, false);
  const status = await scheduler.schedulerStatus(e);
  assert.equal(status.state.deduplication.skippedUnchanged, false);
  assert.equal(status.auditLast.type, 'scheduler_completed');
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
