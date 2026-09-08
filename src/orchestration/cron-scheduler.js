const feedPipeline = require('../ingestion/feed-pipeline');
const forensicLedger = require('../operations/prematch-forensic-ledger');

const SCHEDULER_VERSION = 'cloudflare-cron-orchestrator-v3';
const PUBLIC_STATUS_VERSION = 'betpro-public-pick-cron-status-v3';
const STATE_KEY = 'scheduler:state:v1';
const METRICS_KEY = 'scheduler:metrics:last:v1';
const AUDIT_LAST_KEY = 'scheduler:audit:last:v1';
const LOCK_KEY = 'scheduler:lock:v1';
const DEFAULT_LOCK_TTL_SECONDS = 10 * 60;
const MIN_KV_EXPIRATION_TTL_SECONDS = 60;
const DEFAULT_PEAK_INTERVAL_MINUTES = 15;
const DEFAULT_DAY_INTERVAL_MINUTES = 60;
const DEFAULT_OVERNIGHT_INTERVAL_MINUTES = 120;
const DEFAULT_DAY_START_HOUR_MADRID = 10;
const DEFAULT_PEAK_START_HOUR_MADRID = 17;
const DEFAULT_PEAK_END_HOUR_MADRID = 24;

function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
function safeJson(value, fallback = null) { try { return JSON.parse(value); } catch (e) { return fallback; } }
function number(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function boundedInteger(value, fallback, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, Math.floor(number(value, fallback))));
}
function hashString(value) {
  let hash = 2166136261;
  const text = String(value || '');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function kv(env) { return env?.LIVE_KV || env?.BETPRO_MEMORY || null; }
function schedulerEnabled(env = {}) { return env.BETPRO_CRON_ENABLED === 'true' || env.BETPRO_SCHEDULER_ENABLED === 'true'; }
function dryRunEnabled(env = {}, options = {}) { return options.dryRun !== false && env.BETPRO_CRON_DRY_RUN !== 'false'; }
function clean(value){ return String(value ?? '').trim(); }
// Set only by prematchRuntimeEnv() (src/runtime/live-prematch-schedule-v50.js) for the dedicated
// hourly PREMATCH_CRON ('7 * * * *') tick. It bypasses only the adaptive-cadence temporal gate
// below -- the lock, real provider rate limits/cooldowns inside pipelineRunner, and every
// downstream governance gate (Bet365, 3-bookmaker minimum, freshness, Value, evidence, committee,
// Shadow Ledger, human review) are untouched. LIVE_CRON ('*/15 * * * *') never sets this.
function prematchCronAuthoritative(env = {}) { return clean(env.BETPRO_PREMATCH_CRON_AUTHORITATIVE).toLowerCase() === 'true'; }
function remoteProviderConfigured(env = {}) {
  if (env.BETPRO_FEED_PROVIDER_ENABLED !== 'true') return false;
  if (clean(env.BETPRO_ODDS_API_IO_KEY)) return true;
  const provider = clean(env.BETPRO_FEED_PROVIDER || 'generic').toLowerCase();
  if (provider === 'api-football') return Boolean(clean(env.BETPRO_API_FOOTBALL_KEY));
  if (provider === 'the-odds-api') return Boolean(clean(env.BETPRO_THE_ODDS_API_KEY));
  return Boolean(clean(env.BETPRO_FEED_PROVIDER_URL));
}
function sourceFor(env = {}, options = {}) {
  if (options.source) return options.source;
  return remoteProviderConfigured(env) ? 'remote' : 'fixture';
}
function remoteExecutionAuthorized(env = {}, selectedSource = 'fixture') {
  return selectedSource === 'remote' && remoteProviderConfigured(env);
}
function madridHour(nowMs = Date.now()) {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(nowMs));
  return Number(hour);
}
function cadenceConfig(env = {}) {
  const dayStartHour = boundedInteger(env.BETPRO_CRON_DAY_START_HOUR_MADRID, DEFAULT_DAY_START_HOUR_MADRID, 0, 23);
  const peakStartHour = boundedInteger(env.BETPRO_CRON_PEAK_START_HOUR_MADRID, DEFAULT_PEAK_START_HOUR_MADRID, dayStartHour, 23);
  const peakEndHour = boundedInteger(env.BETPRO_CRON_PEAK_END_HOUR_MADRID, DEFAULT_PEAK_END_HOUR_MADRID, peakStartHour + 1, 24);
  return {
    peakIntervalMinutes: boundedInteger(env.BETPRO_CRON_PEAK_INTERVAL_MINUTES, DEFAULT_PEAK_INTERVAL_MINUTES, 15, 180),
    dayIntervalMinutes: boundedInteger(env.BETPRO_CRON_DAY_INTERVAL_MINUTES, DEFAULT_DAY_INTERVAL_MINUTES, 15, 240),
    overnightIntervalMinutes: boundedInteger(env.BETPRO_CRON_OVERNIGHT_INTERVAL_MINUTES, DEFAULT_OVERNIGHT_INTERVAL_MINUTES, 15, 360),
    dayStartHour,
    peakStartHour,
    peakEndHour,
  };
}
function immediateCandidateActivity(state = {}) {
  const metrics = state?.metrics || {};
  return Number(metrics.picksReadyForReview || 0) > 0 || Boolean(metrics.bestPickId);
}
function cadenceIntervalMinutes(env = {}, state = {}, nowMs = Date.now()) {
  const config = cadenceConfig(env);
  if (immediateCandidateActivity(state)) return config.peakIntervalMinutes;
  const hour = madridHour(nowMs);
  if (hour >= config.peakStartHour && hour < config.peakEndHour) return config.peakIntervalMinutes;
  if (hour >= config.dayStartHour && hour < config.peakStartHour) return config.dayIntervalMinutes;
  return config.overnightIntervalMinutes;
}
function scanCadence(env = {}, state = null, nowMs = Date.now()) {
  const intervalMinutes = cadenceIntervalMinutes(env, state || {}, nowMs);
  const lastRunAt = state?.finishedAt || null;
  const lastRunMs = Date.parse(lastRunAt || '');
  const nextEligibleMs = Number.isFinite(lastRunMs) ? lastRunMs + intervalMinutes * 60_000 : nowMs;
  const config = cadenceConfig(env);
  return {
    intervalMinutes,
    lastRunAt,
    nextEligibleAt: new Date(nextEligibleMs).toISOString(),
    due: !Number.isFinite(lastRunMs) || nowMs >= nextEligibleMs,
    mode: immediateCandidateActivity(state || {}) ? 'candidate_follow_up' : intervalMinutes === config.peakIntervalMinutes ? 'peak' : intervalMinutes === config.dayIntervalMinutes ? 'day' : 'overnight',
  };
}
function canonicalOpportunity(item = {}) {
  return {
    eventId: String(item.eventId || ''),
    market: String(item.market || ''),
    selection: String(item.selection || ''),
    bookmaker: String(item.bookmaker || item.provider || ''),
    odd: Number(item.odd ?? item.entryOdd ?? item.currentOdd ?? 0),
    quoteTimestamp: item.quoteTimestamp || null,
    startTime: item.startTime || item.kickoff || null,
    homeTeam: item.homeTeam || item.fixture?.home || null,
    awayTeam: item.awayTeam || item.fixture?.away || null
  };
}
function buildSnapshot(pipeline = {}) {
  const picks = Array.isArray(pipeline.picks) ? pipeline.picks : [];
  const opportunities = picks.map(pick => canonicalOpportunity({
    eventId: pick.eventId,
    market: pick.market?.name,
    selection: pick.market?.selection,
    bookmaker: pick.odds?.referenceBookmaker,
    odd: pick.odds?.price,
    quoteTimestamp: pick.source?.opportunity?.quoteTimestamp,
    startTime: pick.fixture?.kickoff,
    homeTeam: pick.fixture?.home,
    awayTeam: pick.fixture?.away
  }));
  const oddsByKey = {};
  const eventIds = [];
  for (const item of opportunities) {
    if (item.eventId && !eventIds.includes(item.eventId)) eventIds.push(item.eventId);
    const key = feedPipeline.dedupKey(item);
    oddsByKey[key] = { odd: item.odd, quoteTimestamp: item.quoteTimestamp, fingerprint: hashString(JSON.stringify(item)) };
  }
  return { eventIds: eventIds.sort(), oddsByKey, fingerprint: hashString(JSON.stringify({ eventIds: eventIds.sort(), oddsByKey })) };
}
function detectChanges(previous = {}, current = {}) {
  const previousEvents = new Set(previous.eventIds || []);
  const currentEvents = new Set(current.eventIds || []);
  const newEvents = [...currentEvents].filter(id => !previousEvents.has(id));
  const changedOdds = [];
  for (const [key, value] of Object.entries(current.oddsByKey || {})) {
    const old = previous.oddsByKey?.[key];
    if (!old) continue;
    if (Number(old.odd) !== Number(value.odd) || old.fingerprint !== value.fingerprint) {
      changedOdds.push({ key, previousOdd: old.odd, currentOdd: value.odd });
    }
  }
  return { newEvents, changedOdds, hasChanges: newEvents.length > 0 || changedOdds.length > 0 || !previous.fingerprint };
}
async function readState(env = {}) {
  const store = kv(env);
  if (!store?.get) return { ok: true, configured: false, state: null };
  return { ok: true, configured: true, state: safeJson(await store.get(STATE_KEY), null) };
}
async function writeKv(env, key, value, options) { const store = kv(env); if (store?.put) await store.put(key, JSON.stringify(value), options); }
async function audit(env, type, data = {}, nowMs = Date.now()) {
  const entry = { type, at: nowIso(nowMs), version: SCHEDULER_VERSION, ...data };
  await writeKv(env, AUDIT_LAST_KEY, entry, { expirationTtl: 60 * 60 * 24 * 30 });
  await writeKv(env, `scheduler:audit:${entry.at}:${Math.random().toString(36).slice(2)}`, entry, { expirationTtl: 60 * 60 * 24 * 30 });
  return entry;
}
async function releaseLock(env, runId, nowMs = Date.now()) {
  const store = kv(env);
  if (!store) return { released: false, persisted: false, reason: 'store_unavailable' };
  let existing = null;
  try { existing = store.get ? safeJson(await store.get(LOCK_KEY), null) : null; } catch (e) {}
  const existingExpiresAt = Date.parse(existing?.expiresAt || '');
  if (existing?.runId && existing.runId !== runId && Number.isFinite(existingExpiresAt) && existingExpiresAt > nowMs) {
    return { released: false, persisted: true, reason: 'owner_changed', lockOwner: existing.runId };
  }
  try {
    if (typeof store.delete === 'function') {
      await store.delete(LOCK_KEY);
      return { released: true, persisted: true, method: 'delete' };
    }
    if (typeof store.put === 'function') {
      await store.put(LOCK_KEY, JSON.stringify({ runId, releasedAt: nowIso(nowMs), expiresAt: new Date(nowMs - 1000).toISOString() }), { expirationTtl: MIN_KV_EXPIRATION_TTL_SECONDS });
      return { released: true, persisted: true, method: 'expired_marker' };
    }
  } catch (error) {
    return { released: false, persisted: true, reason: 'release_failed', error: clean(error?.message || error) };
  }
  return { released: false, persisted: false, reason: 'write_unavailable' };
}
async function acquireLock(env, runId, nowMs = Date.now()) {
  const store = kv(env);
  if (!store?.get || !store?.put) return { acquired: true, lockOwner: runId, persisted: false };
  const existing = safeJson(await store.get(LOCK_KEY), null);
  if (existing?.runId && Date.parse(existing.expiresAt || '') > nowMs) return { acquired: false, lockOwner: existing.runId, persisted: true };
  await store.put(LOCK_KEY, JSON.stringify({ runId, acquiredAt: nowIso(nowMs), expiresAt: new Date(nowMs + DEFAULT_LOCK_TTL_SECONDS * 1000).toISOString() }), { expirationTtl: DEFAULT_LOCK_TTL_SECONDS });
  return { acquired: true, lockOwner: runId, persisted: true };
}
async function runCronScheduler({ env = {}, controller = {}, source, force = false, dryRun, fetchImpl, nowMs = Date.now(), pipelineRunner = feedPipeline.runFeedPickPipeline } = {}) {
  const startedAt = nowIso(nowMs);
  const runId = `cron-${startedAt}-${Math.random().toString(36).slice(2, 8)}`;
  const enabled = schedulerEnabled(env) || force;
  const effectiveDryRun = dryRunEnabled(env, { dryRun });
  if (!enabled) {
    const skipped = { ok: true, skipped: true, reason: 'scheduler_disabled', runId, version: SCHEDULER_VERSION, dryRun: true, startedAt, cron: controller?.cron || null };
    await audit(env, 'scheduler_skipped', skipped, nowMs);
    return skipped;
  }
  const lock = await acquireLock(env, runId, nowMs);
  if (!lock.acquired) {
    const skipped = { ok: true, skipped: true, reason: 'lock_active', runId, lockOwner: lock.lockOwner, version: SCHEDULER_VERSION, dryRun: effectiveDryRun, startedAt };
    await audit(env, 'scheduler_lock_skipped', skipped, nowMs);
    return skipped;
  }
  try {
    const previousState = (await readState(env)).state;
    const cadence = scanCadence(env, previousState, nowMs);
    const cadenceOverride = force || prematchCronAuthoritative(env);
    if (!cadenceOverride && !cadence.due) {
      const skipped = { ok: true, skipped: true, reason: 'adaptive_cadence', runId, version: SCHEDULER_VERSION, dryRun: effectiveDryRun, startedAt, cron: controller?.cron || null, cadence };
      await audit(env, 'scheduler_cadence_skipped', skipped, nowMs);
      return skipped;
    }
    await audit(env, 'scheduler_started', { runId, cron: controller?.cron || null, dryRun: effectiveDryRun, cadence }, nowMs);
    const previous = previousState?.snapshot || {};
    const selectedSource = sourceFor(env, { source });
    const allowRemote = remoteExecutionAuthorized(env, selectedSource);
    const pipeline = await pipelineRunner({ env, source: selectedSource, allowRemote, fetchImpl });
    const forensic = prematchCronAuthoritative(env)
      ? await forensicLedger.persistPrematchForensicLedger(env,pipeline,{runId,source:selectedSource,finishedAt:pipeline.completedAt||nowIso(nowMs)})
      : {ok:true,persisted:false,skipped:'NOT_AUTHORITATIVE_PREMATCH_CRON'};
    const snapshot = buildSnapshot(pipeline);
    const changes = detectChanges(previous, snapshot);
    const shouldPersistRun = force || changes.hasChanges;
    const finishedAtMs = nowMs;
    const finishedAt = nowIso(finishedAtMs);
    const metrics = {
      eventsReceived: pipeline.eventsReceived,
      opportunitiesAccepted: pipeline.opportunitiesAccepted,
      opportunitiesRejected: pipeline.opportunitiesRejected,
      picksReadyForReview: pipeline.picks?.length || 0,
      bestPickId: pipeline.bestPick?.id || null,
      providerError: pipeline.metrics?.providerError || null,
      forensicPersisted: forensic.persisted===true,
      forensicBlockedCount: Number(forensic.blockedCount||0)
    };
    const state = {
      version: SCHEDULER_VERSION,
      runId,
      status: pipeline.ok ? 'completed' : 'completed_with_provider_error',
      dryRun: effectiveDryRun,
      cron: controller?.cron || null,
      source: pipeline.source,
      startedAt,
      finishedAt,
      cadence: null,
      deduplication: { fingerprint: snapshot.fingerprint, skippedUnchanged: !shouldPersistRun },
      changes,
      metrics,
      snapshot,
      forensic:{persisted:forensic.persisted===true,runKey:forensic.runKey||null,error:forensic.error||null}
    };
    state.cadence = scanCadence(env, state, finishedAtMs);
    await writeKv(env, STATE_KEY, state, { expirationTtl: 60 * 60 * 24 * 30 });
    await writeKv(env, METRICS_KEY, state.metrics, { expirationTtl: 60 * 60 * 24 * 30 });
    await audit(env, shouldPersistRun ? 'scheduler_completed' : 'scheduler_unchanged', { runId, changes, metrics: state.metrics, dryRun: effectiveDryRun, cadence: state.cadence, forensic:state.forensic }, finishedAtMs);
    return { ok: pipeline.ok, version: SCHEDULER_VERSION, runId, dryRun: effectiveDryRun, skipped: false, changes, cadence: state.cadence, metrics: state.metrics, bestPick: pipeline.bestPick, forensic:state.forensic, stateKey: STATE_KEY, auditKey: AUDIT_LAST_KEY };
  } finally {
    await releaseLock(env, runId, nowMs);
  }
}
async function schedulerStatus(env = {}) {
  const store = kv(env);
  const state = store?.get ? safeJson(await store.get(STATE_KEY), null) : null;
  const metrics = store?.get ? safeJson(await store.get(METRICS_KEY), null) : null;
  const auditLast = store?.get ? safeJson(await store.get(AUDIT_LAST_KEY), null) : null;
  return { ok: true, version: SCHEDULER_VERSION, enabled: schedulerEnabled(env), dryRunDefault: env.BETPRO_CRON_DRY_RUN !== 'false', kvConfigured: !!store, state, metrics, auditLast };
}
function publicProviderError(value) {
  const error=clean(value).toLowerCase();
  if(!error)return null;
  if(error.includes('429')||error.includes('rate')||error.includes('too many requests')||error.includes('requests per minute'))return'RATE_LIMITED';
  if(error.includes('budget')||error.includes('quota'))return'BUDGET_EXHAUSTED';
  if(error.includes('401')||error.includes('403')||error.includes('auth')||error.includes('unauthorized'))return'AUTH_ERROR';
  if(error.includes('timeout')||error.includes('abort'))return'TIMEOUT';
  if(error.includes('invalid')||error.includes('json'))return'INVALID_RESPONSE';
  if(error.includes('empty')||error.includes('insufficient'))return'EMPTY_RESPONSE';
  return'PROVIDER_ERROR';
}
async function schedulerPublicStatus(env = {}, options = {}) {
  const status=await schedulerStatus(env);
  const state=status.state||null;
  const metrics=status.metrics||state?.metrics||{};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const lastRunAt=state?.finishedAt||status.auditLast?.at||null;
  const lastRunMs=Date.parse(lastRunAt||'');
  const ageMinutes=Number.isFinite(lastRunMs)?Math.max(0,Math.floor((nowMs-lastRunMs)/60000)):null;
  const cadence=scanCadence(env,state,nowMs);
  const freshnessLimitMinutes=Math.max(30,cadence.intervalMinutes+15);
  return{
    ok:true,
    version:PUBLIC_STATUS_VERSION,
    scheduler:{
      enabled:status.enabled===true,
      remoteProviderConfigured:remoteProviderConfigured(env),
      status:state?.status||'not_run',
      source:state?.source||null,
      dryRun:state?.dryRun??status.dryRunDefault,
      lastRunAt,
      ageMinutes,
      fresh:ageMinutes!==null&&ageMinutes<=freshnessLimitMinutes,
      cadence,
    },
    metrics:{
      eventsReceived:Number(metrics.eventsReceived||0),
      opportunitiesAccepted:Number(metrics.opportunitiesAccepted||0),
      opportunitiesRejected:Number(metrics.opportunitiesRejected||0),
      picksReadyForReview:Number(metrics.picksReadyForReview||0),
      bestPickPresent:Boolean(metrics.bestPickId),
      providerError:publicProviderError(metrics.providerError)
    },
    safety:{readOnly:true,candidateDetailsExposed:false,publishes:false,externalEffectsExecuted:false,humanReviewRequired:true}
  };
}

module.exports = {
  SCHEDULER_VERSION,
  PUBLIC_STATUS_VERSION,
  STATE_KEY,
  METRICS_KEY,
  AUDIT_LAST_KEY,
  LOCK_KEY,
  DEFAULT_LOCK_TTL_SECONDS,
  MIN_KV_EXPIRATION_TTL_SECONDS,
  DEFAULT_PEAK_INTERVAL_MINUTES,
  DEFAULT_DAY_INTERVAL_MINUTES,
  DEFAULT_OVERNIGHT_INTERVAL_MINUTES,
  remoteProviderConfigured,
  sourceFor,
  remoteExecutionAuthorized,
  madridHour,
  cadenceConfig,
  immediateCandidateActivity,
  cadenceIntervalMinutes,
  scanCadence,
  buildSnapshot,
  detectChanges,
  acquireLock,
  releaseLock,
  runCronScheduler,
  schedulerStatus,
  publicProviderError,
  schedulerPublicStatus,
  prematchCronAuthoritative
};