const feedPipeline = require('../ingestion/feed-pipeline');
const cronScheduler = require('../orchestration/cron-scheduler');
const { registry } = require('../ingestion/provider-orchestrator');
const { apiFootballRateSnapshotAsync } = require('../intelligence/api-football-backpressure');

const EXTERNAL_EFFECTS = Object.freeze({ xPublished: false, telegramSent: false, betPlaced: false, paymentExecuted: false });
const SECRET_KEYS = ['BETPRO_THE_ODDS_API_KEY','BETPRO_API_FOOTBALL_KEY','BETPRO_FEED_PROVIDER_TOKEN'];
const MAX_BLOCKED_CANDIDATE_DIAGNOSTICS = 5;
const MAX_BLOCKED_CANDIDATE_DIAGNOSTICS_CAP = 300;
const MAX_PROVIDER_RECOVERY_UNITS = 2;
function nowIso(){ return new Date().toISOString(); }
function flag(v){ return v === true || String(v || '').toLowerCase() === 'true'; }
function explicitConfirmation(v){ return v === true || v === 1 || String(v ?? '').trim().toLowerCase() === 'true'; }
function has(v){ return String(v || '').trim().length > 0; }
function presence(v){ return { present: has(v) }; }
function ms(start){ return Date.now() - start; }
function stableHash(value){ const text=JSON.stringify(value); let h=2166136261; for(let i=0;i<text.length;i++){ h^=text.charCodeAt(i); h=Math.imul(h,16777619); } return (h>>>0).toString(16).padStart(8,'0'); }
function numeric(value,fallback){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:fallback; }
function recoveryProbeUnits(body={}){
  if(!explicitConfirmation(body.recoveryProbe)) return 0;
  const requested=Math.floor(numeric(body.recoveryProbeUnits,1));
  return Math.max(1,Math.min(MAX_PROVIDER_RECOVERY_UNITS,requested));
}
function providerRecoveryEnvironment(env={},body={}){
  const units=recoveryProbeUnits(body);
  if(!units) return env;
  const defaultBudget=numeric(env.BETPRO_PROVIDER_DAILY_BUDGET,50);
  const oddsConfigured=numeric(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,defaultBudget);
  const apiFootballConfigured=numeric(env.BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET,defaultBudget);
  const oddsBase=Math.max(0,Math.floor(oddsConfigured));
  const apiFootballBase=Math.max(0,Math.floor(apiFootballConfigured));
  return {
    ...env,
    BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:String(oddsBase+units),
    BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET:String(apiFootballBase+units),
    BETPRO_PROVIDER_RECOVERY_PROBE_ACTIVE:'true',
    BETPRO_PROVIDER_RECOVERY_PROBE_BASE_BUDGET:String(oddsBase),
    BETPRO_PROVIDER_RECOVERY_PROBE_THE_ODDS_API_BASE_BUDGET:String(oddsBase),
    BETPRO_PROVIDER_RECOVERY_PROBE_API_FOOTBALL_BASE_BUDGET:String(apiFootballBase),
    BETPRO_PROVIDER_RECOVERY_PROBE_UNITS:String(units)
  };
}
function runtimeEnvironment(){
  const version = globalThis.process?.version || 'unavailable';
  return { runtime: 'cloudflare-worker', node: version };
}
function configuration(env={}, provider='auto'){
  return { adminToken: presence(env.BETPRO_ADMIN_TOKEN), feedProviderEnabled: flag(env.BETPRO_FEED_PROVIDER_ENABLED), selectedProvider: provider === 'auto' ? (env.BETPRO_FEED_PROVIDER || 'auto') : provider, credentials: SECRET_KEYS.map(key => ({ key, present: has(env[key]) })), genericProviderUrl: presence(env.BETPRO_FEED_PROVIDER_URL), kvAvailable: !!env.LIVE_KV, schedulerEnabled: flag(env.BETPRO_CRON_ENABLED || env.BETPRO_SCHEDULER_ENABLED), xPublishingEnabled: flag(env.BETPRO_X_PUBLISH_ENABLED || env.X_PUBLISH_ENABLED || env.TWITTER_PUBLISH_ENABLED), telegramEnabled: has(env.TELEGRAM_BOT_TOKEN) && (has(env.TELEGRAM_CHAT_ID) || has(env.TELEGRAM_CHANNEL_ID)), dryRunForced: true, fixtureDefault: true };
}
// priority/fallbackProviderIds are operational routing metadata (never secrets) -- exposing them
// lets a zero-provider-cost readiness call (source:'fixture', no remote fetch) confirm whether a
// production BETPRO_PROVIDER_<ID>_PRIORITY override has actually propagated, without spending a
// single real provider request to find out.
function safeProviderStatus(providerHealth=[]){
  return providerHealth.map(p => ({ providerId:p.providerId, enabled:!!p.enabled, configured:!!p.configured, priority:Number.isFinite(p.priority)?p.priority:null, fallbackProviderIds:Array.isArray(p.fallbackProviderIds)?p.fallbackProviderIds:[], healthStatus:p.healthStatus || null, error:p.error || null, quota:p.quota || null, freshness:p.freshness || null, secrets:Array.isArray(p.secrets) ? p.secrets.map(s => ({ key:s.key, present: has(s.value) })) : [] }));
}
// result.blocked (pipeline.discarded) only ever contains candidates that already passed the
// Bet365-coverage gate; whenever that gate itself rejects everything (the common case while
// odds-api.io is rate-limited), buildMarketConsensus's own insufficient_bookmakers/market_incomplete
// rows -- carrying the real bookmakerBreakdown -- never reach it. preCoverageBlocked is the
// pre-coverage buildMarketConsensus output, so this merges both sources (deduped by reference,
// since a candidate that passes coverage but is later re-discarded can appear in both).
function combineBlockedSources(primary=[], secondary=[]){
  return [...new Set([...(Array.isArray(primary)?primary:[]),...(Array.isArray(secondary)?secondary:[])])];
}
function blockedCandidateDiagnosticsLimit(body={}){
  const requested = Number(body?.diagnosticsLimit);
  if (!Number.isFinite(requested) || requested <= 0) return MAX_BLOCKED_CANDIDATE_DIAGNOSTICS;
  return Math.min(Math.trunc(requested), MAX_BLOCKED_CANDIDATE_DIAGNOSTICS_CAP);
}
function boundedBlockedCandidates(blocked=[], limit=MAX_BLOCKED_CANDIDATE_DIAGNOSTICS){
  return (Array.isArray(blocked) ? blocked : []).slice(0, limit).map(item => ({
    eventId: item?.eventId || item?.fixtureId || null,
    homeTeam: item?.homeTeam || item?.home || null,
    awayTeam: item?.awayTeam || item?.away || null,
    kickoff: item?.kickoff || item?.startTime || null,
    market: item?.market || null,
    selection: item?.selection || null,
    line: Number.isFinite(Number(item?.line)) ? Number(item.line) : null,
    bookmaker: item?.bookmaker || item?.provider || null,
    reasonCodes: [...new Set([...(item?.reasonCodes || []), ...(item?.blockedReasons || []), ...(item?.blockers || [])])],
    marketIdentity: item?.marketIdentity || null,
    validBookmakerCount: Number.isFinite(item?.validBookmakerCount) ? item.validBookmakerCount : null,
    requiredBookmakerCount: Number.isFinite(item?.requiredBookmakerCount) ? item.requiredBookmakerCount : null,
    selectionsPresent: Array.isArray(item?.selectionsPresent) ? item.selectionsPresent : null,
    selectionsMissing: Array.isArray(item?.selectionsMissing) ? item.selectionsMissing : null,
    bookmakerBreakdown: Array.isArray(item?.bookmakerBreakdown) ? item.bookmakerBreakdown : null,
    intelligenceEvidence: item?.intelligenceEvidence || null,
    bet365Reference: item?.bet365Reference || null
  }));
}
// 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
// exhausted mid-day via a live read-only observer, while wrangler.toml's static
// BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET="75000" was nowhere near reached -- that config is
// not this account's real effective daily capacity and must never be reported as such). Reads
// api-football-backpressure.js's real, KV-persisted daily-quota state via its zero-provider-cost
// snapshotAsync() (a pure KV read, never a real API-Football HTTP call, so this status check is
// itself exempt from the very budget it reports on) -- exposing exactly the real numbers a human
// or a read-only GitHub Actions observer needs: requests actually made today, per-lane breakdown,
// whether a daily exhaustion is currently known-active, when it was last observed, and the
// current effective 95%/5% reservation split. Never derives anything from a configured ceiling.
async function apiFootballQuotaStatus(env={}){
  try {
    const snap = await apiFootballRateSnapshotAsync(env.LIVE_KV || env.BETPRO_MEMORY || null);
    return {
      day: snap.dailyQuota.day,
      totalRequestsToday: snap.dailyQuota.totalRequestsToday,
      byLane: snap.dailyQuota.byLane,
      exhaustion: snap.dailyQuota.exhaustion,
      reservation: snap.dailyQuota.reservation,
      perMinute: { limit: snap.limit, remaining: snap.remaining, windowStartedAt: snap.windowStartedAt },
      lastObserved: snap.lastObserved,
      available: true
    };
  } catch (e) {
    return { available: false, error: String(e?.message || e || '').trim() };
  }
}
async function operationalReadinessStatus(env={}, base={}){
  const providerHealth = base.providerHealth || await registry(env);
  const scheduler = base.schedulerStatus || await cronScheduler.schedulerStatus(env);
  const cfg = base.configuration || configuration(env);
  const blockers = [...new Set(base.blockers || [])];
  const warnings = [...new Set(base.warnings || [])];
  if (!cfg.adminToken.present) blockers.push('ADMIN_TOKEN_MISSING');
  if (!cfg.kvAvailable) blockers.push('KV_BINDING_MISSING');
  if (!cfg.dryRunForced) blockers.push('DRY_RUN_NOT_FORCED');
  const apiFootballQuota = base.apiFootballQuota || await apiFootballQuotaStatus(env);
  if (apiFootballQuota.available && apiFootballQuota.exhaustion?.active) warnings.push('API_FOOTBALL_DAILY_QUOTA_KNOWN_EXHAUSTED');
  return {
    ready: blockers.length === 0,
    blockers:[...new Set(blockers)],
    warnings,
    providerStatus: { enabled:cfg.feedProviderEnabled, selectedProvider:cfg.selectedProvider, providers:safeProviderStatus(providerHealth), credentials:cfg.credentials, genericProviderUrl:cfg.genericProviderUrl },
    apiFootballQuotaStatus: apiFootballQuota,
    schedulerStatus: { enabled:!!scheduler.enabled, dryRunDefault:scheduler.dryRunDefault !== false, kvConfigured:!!scheduler.kvConfigured, statePresent:!!scheduler.state, metricsPresent:!!scheduler.metrics, auditPresent:!!scheduler.auditLast },
    kvStatus: { configured:cfg.kvAvailable, auditWritable:!!env?.LIVE_KV?.put },
    xStatus: { enabled:cfg.xPublishingEnabled, token:presence(env.X_BEARER_TOKEN || env.TWITTER_BEARER_TOKEN || env.X_ACCESS_TOKEN), publishSuppressed:true },
    telegramStatus: { enabled:cfg.telegramEnabled, botToken:presence(env.TELEGRAM_BOT_TOKEN), chat:presence(env.TELEGRAM_CHAT_ID || env.TELEGRAM_CHANNEL_ID), sendSuppressed:true },
    adminStatus: { token:cfg.adminToken },
    dryRunStatus: { forced:true, enabled:true },
    externalEffects:{...EXTERNAL_EFFECTS}
  };
}
function phase(durationMs=0, extra={}){ return { ok: true, durationMs, ...extra }; }
function summarizeBlocked(result={}){
  const counts = {};
  for (const item of Array.isArray(result.blocked) ? result.blocked : []) {
    for (const code of [...new Set([...(item.reasonCodes || []), ...(item.blockedReasons || []), ...(item.blockers || [])])]) {
      if (code) counts[code] = (counts[code] || 0) + 1;
    }
  }
  const reasons = Object.entries(counts).map(([code,count]) => ({ code, count })).sort((a,b) => b.count - a.count || a.code.localeCompare(b.code));
  let rootCause = null;
  if (counts.REFERENCE_BOOKMAKER_ODD_MISSING) rootCause = 'BET365_REFERENCE_SOURCE_REQUIRED';
  else if (counts.OUTSIDE_SAME_DAY_WINDOW) rootCause = 'NO_EVENTS_INSIDE_24H_WINDOW';
  else if (counts.MISSING_HISTORICAL_EVIDENCE || counts.MISSING_SPORTING_EVIDENCE || counts.MISSING_MARKET_EVIDENCE) rootCause = 'INTELLIGENCE_EVIDENCE_JOIN_REQUIRED';
  else if (reasons.length) rootCause = reasons[0].code;
  return {
    blockedCandidates: Array.isArray(result.blocked) ? result.blocked.length : 0,
    uniqueReasonCodes: reasons.length,
    rootCause,
    providerCapability: result.selectedProvider === 'the-odds-api' && counts.REFERENCE_BOOKMAKER_ODD_MISSING ? 'CONSENSUS_ONLY_NO_BET365_REFERENCE' : 'UNKNOWN_OR_COMPATIBLE',
    reasons
  };
}
function blockersFrom(result, cfg, opts){
  const blockers=[]; const warnings=[];
  if (opts.source === 'remote') { if (!opts.confirmRemote) blockers.push('REMOTE_NOT_CONFIRMED'); if (!cfg.feedProviderEnabled) blockers.push('PROVIDER_NOT_CONFIGURED'); const anyCred = cfg.credentials.some(x=>x.present) || cfg.genericProviderUrl.present; if (!anyCred) blockers.push('PROVIDER_CREDENTIALS_MISSING'); }
  if (result?.metrics?.providerError) blockers.push(result.metrics.providerError);
  if (!result?.eventsReceived) blockers.push('EMPTY_DATA');
  if (result?.freshness?.marketsAccepted === 0 && opts.source === 'remote') blockers.push('STALE_OR_INVALID_DATA');
  if (!result?.opportunitiesAccepted) blockers.push('NO_VALID_OPPORTUNITIES');
  if (!result?.bestPick && Array.isArray(result?.blocked) && result.blocked.length) blockers.push('ALL_PICKS_BLOCKED');
  if (!result?.bestPick) blockers.push('NO_BEST_PICK');
  if (!cfg.kvAvailable) blockers.push('KV_BINDING_MISSING');
  if (cfg.xPublishingEnabled) warnings.push('X_PUBLISH_CONFIGURED_BUT_SUPPRESSED');
  if (cfg.telegramEnabled) warnings.push('TELEGRAM_CONFIGURED_BUT_SUPPRESSED');
  if (opts.publishRequested) blockers.push('EXTERNAL_EFFECTS_REQUESTED');
  return { blockers:[...new Set(blockers)], warnings:[...new Set(warnings)] };
}
async function writeAudit(env, report){ const entry={ at:report.timestamp, fingerprint:report.audit.fingerprint, ready:report.ready, blockers:report.blockers }; if(env?.LIVE_KV?.put){ await env.LIVE_KV.put('operations:readiness:last', JSON.stringify(entry), { expirationTtl:60*60*24*30 }); } return { kvWritten: !!env?.LIVE_KV?.put, ...entry }; }
async function buildReadinessReport({ env={}, body={}, fetchImpl }={}){
  const started=Date.now(); const timestamp=nowIso(); const source = body.source === 'remote' || body.remote === true || body.provider ? 'remote' : 'fixture'; const provider = body.provider || body.requestedProvider || 'auto'; const confirmRemote = explicitConfirmation(body.confirmRemote); const publishRequested = !!(body.publish || body.autopublish || body.telegramSend || body.xPublish || body.externalEffects);
  const runtimeEnv=providerRecoveryEnvironment(env,body);
  const cfg = configuration(runtimeEnv, provider); const healthStart=Date.now(); const providerHealth = await registry(runtimeEnv); const healthMs=ms(healthStart); const runStart=Date.now(); const result = await feedPipeline.runFeedPickPipeline({ env:runtimeEnv, source, requestedProvider: provider, allowRemote: source === 'remote' && confirmRemote, fetchImpl }); const runMs=ms(runStart);
  const clv = result.bestPick?.clv || result.picks?.[0]?.clv || null; const kelly = result.bestPick?.kelly || result.picks?.[0]?.kelly || null; const diagnostics = summarizeBlocked(result); const blockedCandidates = boundedBlockedCandidates(combineBlockedSources(result.blocked, result.preCoverageBlocked), blockedCandidateDiagnosticsLimit(body)); const { blockers, warnings } = blockersFrom(result, cfg, { source, confirmRemote, publishRequested }); if (source === 'remote' && providerHealth.length && providerHealth.every(p => p.healthStatus !== 'HEALTHY')) blockers.push('ALL_PROVIDERS_UNHEALTHY');
  const fingerprint = stableHash({ timestamp, source, provider, selectedProvider: result.selectedProvider, bestPick: result.bestPick?.id || null, blockers });
  const status = await operationalReadinessStatus(runtimeEnv, { configuration:cfg, providerHealth, blockers, warnings });
  const recoveryUnits=recoveryProbeUnits(body),recoveryRequested=recoveryUnits>0;
  const defaultRecoveryBudget=numeric(env.BETPRO_PROVIDER_DAILY_BUDGET,50);
  const oddsBaseRecoveryBudget=numeric(runtimeEnv.BETPRO_PROVIDER_RECOVERY_PROBE_THE_ODDS_API_BASE_BUDGET,numeric(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,defaultRecoveryBudget));
  const apiFootballBaseRecoveryBudget=numeric(runtimeEnv.BETPRO_PROVIDER_RECOVERY_PROBE_API_FOOTBALL_BASE_BUDGET,numeric(env.BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET,defaultRecoveryBudget));
  const oddsEffectiveRecoveryBudget=numeric(runtimeEnv.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,oddsBaseRecoveryBudget);
  const apiFootballEffectiveRecoveryBudget=numeric(runtimeEnv.BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET,apiFootballBaseRecoveryBudget);
  const report = { ...status, dryRun: true, timestamp, environment: runtimeEnvironment(), configuration: cfg, providerRecoveryProbe:{requested:recoveryRequested,active:flag(runtimeEnv.BETPRO_PROVIDER_RECOVERY_PROBE_ACTIVE),provider:'the-odds-api+api-football',baseDailyBudget:oddsBaseRecoveryBudget,effectiveDailyBudget:oddsEffectiveRecoveryBudget,maxExtraAttempts:recoveryUnits,providers:[{providerId:'the-odds-api',baseDailyBudget:oddsBaseRecoveryBudget,effectiveDailyBudget:oddsEffectiveRecoveryBudget},{providerId:'api-football',baseDailyBudget:apiFootballBaseRecoveryBudget,effectiveDailyBudget:apiFootballEffectiveRecoveryBudget}]}, provider: { requested: provider, selected: result.selectedProvider, source, fallbackUsed: !!result.fallbackUsed, attempts: result.attempts || [] }, providerHealth:safeProviderStatus(providerHealth), ingestion: phase(runMs, { eventsReceived: result.eventsReceived || 0, source: result.source, providerError: result.metrics?.providerError || null }), normalization: phase(0, { accepted: result.opportunitiesAccepted || 0, rejected: result.opportunitiesRejected || 0, rejectionReasons: result.rejectionReasons || {}, consensus: result.metrics?.consensus || {} }), deduplication: phase(0, { duplicates: result.rejectionReasons?.duplicate_opportunity || 0 }), scoring: phase(0, { opportunitiesGenerated: result.metrics?.total || 0, opportunitiesBlocked: result.blocked?.length || 0, reasonCodes: diagnostics.reasons.map(x=>x.code), blockerSummary:diagnostics }), blockedCandidates, prematchMarketCandidates: result.picks || [], clv: clv || { ok:false, reason:'no_pick' }, kelly: kelly || { ok:false, reason:'no_pick' }, ranking: { ok: !!result.bestPick, picksGenerated: result.picks?.length || 0, bestPickId: result.bestPick?.id || null, blocked: result.blocked?.length || 0 }, bestPick: result.bestPick || null, canonicalPick: result.bestPick || null, previews: { x: result.twitterPreview || '', telegram: result.telegramPreview || '' }, metrics: { totalDurationMs: ms(started), providerHealthDurationMs: healthMs, pipelineDurationMs: runMs, eventsReceived: result.eventsReceived || 0, accepted: result.opportunitiesAccepted || 0, discarded: result.opportunitiesRejected || 0, duplicates: result.rejectionReasons?.duplicate_opportunity || 0, picksGenerated: result.picks?.length || 0, consensusGenerated: result.metrics?.consensus?.generated || 0, blockedInsufficientBookmakers: result.metrics?.consensus?.blockedInsufficientBookmakers || 0, blockedIncompleteMarket: result.metrics?.consensus?.blockedIncompleteMarket || 0, blockedInvalidOdds: result.metrics?.consensus?.blockedInvalidOdds || 0, blockedStale: result.metrics?.consensus?.blockedStale || 0, blockedUnstableConsensus: result.metrics?.consensus?.blockedUnstableConsensus || 0, fallbackUsed: !!result.fallbackUsed, selectedProvider: result.selectedProvider || null }, audit: { fingerprint, kvWritten:false, entries:['ingestion_started','data_accepted','data_discarded','pipeline_execution','final_result'] } };
  try { report.audit = { ...report.audit, ...(await writeAudit(runtimeEnv, report)) }; } catch(e) { report.warnings.push('AUDIT_KV_WRITE_FAILED'); }
  return report;
}
async function readinessStatus(env={}){ return { ok:true, dryRun:true, timestamp:nowIso(), ...(await operationalReadinessStatus(env)), note:'Use POST /api/operations/readiness/run for the protected staging dry-run.' }; }
module.exports={ buildReadinessReport, readinessStatus, configuration, operationalReadinessStatus, apiFootballQuotaStatus, runtimeEnvironment, EXTERNAL_EFFECTS, explicitConfirmation, summarizeBlocked, boundedBlockedCandidates, combineBlockedSources, blockedCandidateDiagnosticsLimit, providerRecoveryEnvironment, recoveryProbeUnits, MAX_PROVIDER_RECOVERY_UNITS, MAX_BLOCKED_CANDIDATE_DIAGNOSTICS, MAX_BLOCKED_CANDIDATE_DIAGNOSTICS_CAP };