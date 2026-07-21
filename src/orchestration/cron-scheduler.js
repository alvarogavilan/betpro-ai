const feedPipeline = require('../ingestion/feed-pipeline');

const SCHEDULER_VERSION = 'cloudflare-cron-orchestrator-v1';
const PUBLIC_STATUS_VERSION = 'betpro-public-pick-cron-status-v1';
const STATE_KEY = 'scheduler:state:v1';
const METRICS_KEY = 'scheduler:metrics:last:v1';
const AUDIT_LAST_KEY = 'scheduler:audit:last:v1';
const LOCK_KEY = 'scheduler:lock:v1';
const DEFAULT_LOCK_TTL_SECONDS = 10 * 60;

function nowIso() { return new Date().toISOString(); }
function safeJson(value, fallback = null) { try { return JSON.parse(value); } catch (e) { return fallback; } }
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
async function audit(env, type, data = {}) {
  const entry = { type, at: nowIso(), version: SCHEDULER_VERSION, ...data };
  await writeKv(env, AUDIT_LAST_KEY, entry, { expirationTtl: 60 * 60 * 24 * 30 });
  await writeKv(env, `scheduler:audit:${entry.at}:${Math.random().toString(36).slice(2)}`, entry, { expirationTtl: 60 * 60 * 24 * 30 });
  return entry;
}
async function releaseLock(env, runId) {
  const store = kv(env);
  if (!store?.put) return;
  await store.put(LOCK_KEY, JSON.stringify({ runId, releasedAt: nowIso(), expiresAt: new Date(Date.now() - 1000).toISOString() }), { expirationTtl: 1 });
}
async function acquireLock(env, runId) {
  const store = kv(env);
  if (!store?.get || !store?.put) return { acquired: true, lockOwner: runId, persisted: false };
  const existing = safeJson(await store.get(LOCK_KEY), null);
  if (existing?.runId && Date.parse(existing.expiresAt || '') > Date.now()) return { acquired: false, lockOwner: existing.runId, persisted: true };
  await store.put(LOCK_KEY, JSON.stringify({ runId, acquiredAt: nowIso(), expiresAt: new Date(Date.now() + DEFAULT_LOCK_TTL_SECONDS * 1000).toISOString() }), { expirationTtl: DEFAULT_LOCK_TTL_SECONDS });
  return { acquired: true, lockOwner: runId, persisted: true };
}
async function runCronScheduler({ env = {}, controller = {}, source, force = false, dryRun, fetchImpl } = {}) {
  const startedAt = nowIso();
  const runId = `cron-${startedAt}-${Math.random().toString(36).slice(2, 8)}`;
  const enabled = schedulerEnabled(env) || force;
  const effectiveDryRun = dryRunEnabled(env, { dryRun });
  if (!enabled) {
    const skipped = { ok: true, skipped: true, reason: 'scheduler_disabled', runId, version: SCHEDULER_VERSION, dryRun: true, startedAt, cron: controller?.cron || null };
    await audit(env, 'scheduler_skipped', skipped);
    return skipped;
  }
  const lock = await acquireLock(env, runId);
  if (!lock.acquired) {
    const skipped = { ok: true, skipped: true, reason: 'lock_active', runId, lockOwner: lock.lockOwner, version: SCHEDULER_VERSION, dryRun: effectiveDryRun, startedAt };
    await audit(env, 'scheduler_lock_skipped', skipped);
    return skipped;
  }
  await audit(env, 'scheduler_started', { runId, cron: controller?.cron || null, dryRun: effectiveDryRun });
  const previous = (await readState(env)).state?.snapshot || {};
  const pipeline = await feedPipeline.runFeedPickPipeline({ env, source: sourceFor(env, { source }), fetchImpl });
  const snapshot = buildSnapshot(pipeline);
  const changes = detectChanges(previous, snapshot);
  const shouldPersistRun = force || changes.hasChanges;
  const finishedAt = nowIso();
  const state = {
    version: SCHEDULER_VERSION,
    runId,
    status: pipeline.ok ? 'completed' : 'completed_with_provider_error',
    dryRun: effectiveDryRun,
    cron: controller?.cron || null,
    source: pipeline.source,
    startedAt,
    finishedAt,
    deduplication: { fingerprint: snapshot.fingerprint, skippedUnchanged: !shouldPersistRun },
    changes,
    metrics: {
      eventsReceived: pipeline.eventsReceived,
      opportunitiesAccepted: pipeline.opportunitiesAccepted,
      opportunitiesRejected: pipeline.opportunitiesRejected,
      picksReadyForReview: pipeline.picks?.length || 0,
      bestPickId: pipeline.bestPick?.id || null,
      providerError: pipeline.metrics?.providerError || null
    },
    snapshot
  };
  await writeKv(env, STATE_KEY, state, { expirationTtl: 60 * 60 * 24 * 30 });
  await writeKv(env, METRICS_KEY, state.metrics, { expirationTtl: 60 * 60 * 24 * 30 });
  await audit(env, shouldPersistRun ? 'scheduler_completed' : 'scheduler_unchanged', { runId, changes, metrics: state.metrics, dryRun: effectiveDryRun });
  await releaseLock(env, runId);
  return { ok: pipeline.ok, version: SCHEDULER_VERSION, runId, dryRun: effectiveDryRun, skipped: false, changes, metrics: state.metrics, bestPick: pipeline.bestPick, stateKey: STATE_KEY, auditKey: AUDIT_LAST_KEY };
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
  const status=await schedulerStatus(env),state=status.state||null,metrics=status.metrics||state?.metrics||{},nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),lastRunAt=state?.finishedAt||status.auditLast?.at||null,lastRunMs=Date.parse(lastRunAt||''),ageMinutes=Number.isFinite(lastRunMs)?Math.max(0,Math.floor((nowMs-lastRunMs)/60000)):null;
  return{ok:true,version:PUBLIC_STATUS_VERSION,scheduler:{enabled:status.enabled===true,remoteProviderConfigured:remoteProviderConfigured(env),status:state?.status||'not_run',source:state?.source||null,dryRun:state?.dryRun??status.dryRunDefault,lastRunAt,ageMinutes,fresh:ageMinutes!==null&&ageMinutes<=30},metrics:{eventsReceived:Number(metrics.eventsReceived||0),opportunitiesAccepted:Number(metrics.opportunitiesAccepted||0),opportunitiesRejected:Number(metrics.opportunitiesRejected||0),picksReadyForReview:Number(metrics.picksReadyForReview||0),bestPickPresent:Boolean(metrics.bestPickId),providerError:publicProviderError(metrics.providerError)},safety:{readOnly:true,candidateDetailsExposed:false,publishes:false,externalEffectsExecuted:false,humanReviewRequired:true}};
}

module.exports = { SCHEDULER_VERSION, PUBLIC_STATUS_VERSION, STATE_KEY, METRICS_KEY, AUDIT_LAST_KEY, remoteProviderConfigured, sourceFor, buildSnapshot, detectChanges, runCronScheduler, schedulerStatus, publicProviderError, schedulerPublicStatus };