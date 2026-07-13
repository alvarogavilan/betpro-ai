const { orchestratePickPipeline } = require('../orchestration/pick-pipeline-orchestrator');
const { buildFixtureFeed } = require('./feed-fixtures');
const { fetchProviderFeed, providerStatus } = require('./provider-adapters');
const { registry, orchestrateProviderFetch } = require('./provider-orchestrator');

const ALLOWED_MARKETS = new Set(['match_winner', 'total_goals_over_2_5', 'both_teams_to_score']);
const ALLOWED_STATUS = new Set(['scheduled', 'not_started', 'pre_match']);
const CACHE_KEY = 'feed:ingestion:last-preview:v1';

function nowIso() { return new Date().toISOString(); }
function validDate(value) { const t = Date.parse(value); return Number.isFinite(t) ? new Date(t).toISOString() : null; }
function dedupKey(o) { return [o.eventId, o.market, o.selection, o.bookmaker].map(x => String(x).toLowerCase()).join('|'); }
async function audit(env, type, data = {}) {
  const entry = { type, at: nowIso(), ...data };
  if (env?.LIVE_KV?.put) {
    try { await env.LIVE_KV.put(`feed:audit:${entry.at}:${Math.random().toString(36).slice(2)}`, JSON.stringify(entry), { expirationTtl: 60 * 60 * 24 * 30 }); } catch (e) {}
    try { await env.LIVE_KV.put('feed:audit:last', JSON.stringify(entry), { expirationTtl: 60 * 60 * 24 * 30 }); } catch (e) {}
  }
  return entry;
}

function reject(rejections, reason, item) { rejections.push({ reason, item }); }

function metricSource(value, presentSource) {
  return value === undefined || value === null || value === '' ? 'missing' : presentSource;
}

function hasRealModelMetrics(q = {}) {
  return q.modelProbabilityPct !== undefined && q.modelProbabilityPct !== null && q.modelProbabilityPct !== '' &&
    q.confidence !== undefined && q.confidence !== null && q.confidence !== '' &&
    q.expectedValue !== undefined && q.expectedValue !== null && q.expectedValue !== '' &&
    q.expectedEdge !== undefined && q.expectedEdge !== null && q.expectedEdge !== '' &&
    q.dataQuality !== undefined && q.dataQuality !== null && q.dataQuality !== '' &&
    q.risk !== undefined && q.risk !== null && q.risk !== '';
}

function normalizeFeed(raw, options = {}) {
  const requireRealMetrics = options.requireRealMetrics === true;
  const accepted = [], rejected = [], seen = new Set();
  const events = Array.isArray(raw?.events) ? raw.events : [];
  for (const ev of events) {
    const eventId = String(ev?.id || ev?.eventId || '').trim();
    const sport = String(ev?.sport || '').trim().toLowerCase();
    const competition = String(ev?.competition || ev?.league || '').trim();
    const startsAt = validDate(ev?.startsAt || ev?.startTime || ev?.kickoff);
    const homeTeam = String(ev?.homeTeam || ev?.home || '').trim();
    const awayTeam = String(ev?.awayTeam || ev?.away || '').trim();
    const status = String(ev?.status || '').trim().toLowerCase();
    const eventMissing = !eventId || !sport || !competition || !startsAt || !homeTeam || !awayTeam || !status;
    const started = startsAt && Date.parse(startsAt) <= Date.now();
    const odds = Array.isArray(ev?.odds) ? ev.odds : [];
    for (const q of odds) {
      const market = String(q?.market || '').trim();
      const selection = String(q?.selection || '').trim();
      const bookmaker = String(q?.bookmaker || q?.provider || raw?.source || '').trim();
      const quoteTimestamp = validDate(q?.timestamp || q?.quoteTimestamp || raw?.fetchedAt);
      const decimalOdd = Number(q?.decimalOdd ?? q?.odd ?? q?.price);
      if (eventMissing || !market || !selection || !bookmaker || !quoteTimestamp) { reject(rejected, 'missing_required_fields', { ev, q }); continue; }
      if (!Number.isFinite(decimalOdd) || decimalOdd <= 1) { reject(rejected, 'invalid_decimal_odd', { ev, q }); continue; }
      if (!ALLOWED_STATUS.has(status) || started) { reject(rejected, 'event_not_allowed_or_started', { eventId, status, startsAt }); continue; }
      if (!ALLOWED_MARKETS.has(market)) { reject(rejected, 'unknown_market', { eventId, market }); continue; }
      const realMetrics = hasRealModelMetrics(q);
      const missingRealMetrics = requireRealMetrics && !realMetrics;
      const reasonCodes = missingRealMetrics ? ['MODEL_METRICS_MISSING', 'DEMO_METRICS_BLOCKED'] : [];
      const blockedReasons = [...reasonCodes];
      const normalized = {
        opportunityId: `INGEST-${eventId}-${market}-${selection}-${bookmaker}`.replace(/[^A-Za-z0-9_-]+/g, '-'),
        eventId, sport, competition, startTime: startsAt, kickoff: startsAt,
        homeTeam, awayTeam, market, selection, odd: decimalOdd, entryOdd: decimalOdd, currentOdd: decimalOdd,
        bookmaker, provider: bookmaker, quoteTimestamp, status: 'PRE_MATCH', quoteStatus: 'VERIFICADA',
        radarState: missingRealMetrics ? 'BLOCKED' : (q.radarState || (requireRealMetrics ? 'ANALYZE' : 'OPPORTUNITY')),
        confidence: missingRealMetrics ? 0 : (requireRealMetrics ? q.confidence : (q.confidence ?? 70)),
        expectedValue: missingRealMetrics ? 0 : (requireRealMetrics ? q.expectedValue : (q.expectedValue ?? 4)),
        expectedEdge: missingRealMetrics ? 0 : (requireRealMetrics ? q.expectedEdge : (q.expectedEdge ?? 3)),
        dataQuality: missingRealMetrics ? 0 : (requireRealMetrics ? q.dataQuality : (q.dataQuality ?? 75)),
        risk: missingRealMetrics ? 100 : (requireRealMetrics ? q.risk : (q.risk ?? 40)),
        projectedClosingOdd: q.projectedClosingOdd, fairOdd: q.fairOdd, modelProbabilityPct: q.modelProbabilityPct,
        ruleStatus: missingRealMetrics ? 'BLOCKED' : (q.ruleStatus || (requireRealMetrics ? 'UNKNOWN' : 'PASSED')),
        reasonCodes, blockedReasons,
        metricsSource: {
          odds: 'provider',
          modelProbabilityPct: metricSource(q.modelProbabilityPct, requireRealMetrics ? 'model' : 'demo'),
          confidence: metricSource(q.confidence, requireRealMetrics ? 'model' : 'demo'),
          expectedValue: metricSource(q.expectedValue, requireRealMetrics ? 'model' : 'demo'),
          expectedEdge: metricSource(q.expectedEdge, requireRealMetrics ? 'model' : 'demo'),
          dataQuality: metricSource(q.dataQuality, requireRealMetrics ? 'model' : 'demo'),
          risk: metricSource(q.risk, requireRealMetrics ? 'model' : 'demo'),
          mode: missingRealMetrics ? 'blocked_missing_model_metrics' : (requireRealMetrics ? 'real_model_metrics' : 'demo_or_fixture_metrics')
        },
        odds: { current: decimalOdd, market: q.marketOdd || decimalOdd, verified: true }
      };
      const key = dedupKey(normalized);
      if (seen.has(key)) { reject(rejected, 'duplicate_opportunity', normalized); continue; }
      seen.add(key); accepted.push(normalized);
    }
  }
  return { accepted, rejected };
}

async function fetchRemoteFeed(env, fetchImpl = fetch) {
  return fetchProviderFeed(env, fetchImpl);
}


async function getRawFeed({ env = {}, source = 'fixture', fetchImpl, requestedProvider, allowRemote } = {}) {
  if (source === 'remote') {
    const orchestrated = await orchestrateProviderFetch({ env, requestedProvider, allowRemote, fetchImpl });
    return { raw: orchestrated.raw || { source: 'blocked', fetchedAt: nowIso(), events: [] }, orchestration: orchestrated };
  }
  return { raw: buildFixtureFeed(), orchestration: null };
}

async function runFeedPickPipeline({ env = {}, source = 'fixture', fetchImpl, requestedProvider = 'auto', allowRemote = false } = {}) {
  const fetchedAt = nowIso();
  await audit(env, 'ingestion_started', { source });
  let raw, providerError = null;
  let orchestration = null;
  try { const got = await getRawFeed({ env, source, fetchImpl, requestedProvider, allowRemote }); raw = got.raw; orchestration = got.orchestration; if (orchestration?.blocked) providerError = orchestration.errorType || 'provider_blocked'; }
  catch (e) { providerError = String(e?.message || e); await audit(env, 'provider_error', { source, error: providerError }); raw = { source, fetchedAt, events: [] }; }
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: source === 'remote' });
  await audit(env, 'data_accepted', { count: accepted.length });
  await audit(env, 'data_discarded', { count: rejected.length, reasons: rejectionReasons(rejected) });
  await audit(env, 'pipeline_execution', { opportunities: accepted.length });
  const pipeline = await orchestratePickPipeline(accepted);
  const completedAt = nowIso();
  const result = {
    ok: !providerError, source: raw.source || source, fetchedAt, dryRun: true, requestedProvider, selectedProvider: orchestration?.selectedProvider || (source === 'fixture' ? 'fixture' : null), fallbackUsed: !!orchestration?.fallbackUsed, attempts: orchestration?.attempts || [], providerHealth: orchestration?.providerHealth || null, startedAt: fetchedAt, completedAt, durationMs: Date.parse(completedAt) - Date.parse(fetchedAt), quota: orchestration?.providerHealth?.find(p => p.providerId === orchestration?.selectedProvider)?.quota || null, freshness: orchestration?.freshness || null, eventsReceived: Array.isArray(raw.events) ? raw.events.length : 0,
    opportunitiesAccepted: accepted.length, opportunitiesRejected: rejected.length, rejectionReasons: rejectionReasons(rejected),
    bestPick: pipeline.bestPick, picks: pipeline.picks, blocked: pipeline.discarded, metrics: { ...pipeline.metrics, providerError },
    twitterPreview: pipeline.tweetPreview, telegramPreview: pipeline.telegramPreview, safety: pipeline.safety, externalEffects: { xPublished: false, telegramSent: false, betPlaced: false, paymentExecuted: false }
  };
  if (env?.LIVE_KV?.put) { try { await env.LIVE_KV.put(CACHE_KEY, JSON.stringify(result), { expirationTtl: 300 }); } catch (e) {} }
  await audit(env, 'final_result', { bestPickId: result.bestPick?.id || null, dryRun: true });
  return result;
}
function rejectionReasons(rejected) { return rejected.reduce((acc, r) => { acc[r.reason] = (acc[r.reason] || 0) + 1; return acc; }, {}); }
async function feedStatus(env = {}) { return { ok: true, sourceDefault: 'fixture', dryRun: true, kvConfigured: !!env.LIVE_KV, remoteConfigured: providerStatus(env).configured, provider: providerStatus(env), providers: await registry(env), allowedMarkets: [...ALLOWED_MARKETS], cacheKey: CACHE_KEY }; }
async function providersStatus(env = {}) { return { ok: true, dryRun: true, providers: await registry(env) }; }
async function providersTest({ env = {}, body = {}, fetchImpl } = {}) { const remote = body.source === 'remote' || body.provider || body.requestedProvider; const allowRemote = body.confirmRemote === true && body.dryRun !== false; return runFeedPickPipeline({ env, source: remote ? 'remote' : 'fixture', requestedProvider: body.provider || body.requestedProvider || 'auto', allowRemote, fetchImpl }); }
async function runProvidersDry({ env = {}, body = {}, fetchImpl } = {}) { const remote = body.source === 'remote' || body.provider || body.requestedProvider; const allowRemote = body.confirmRemote === true && body.dryRun !== false; return runFeedPickPipeline({ env, source: remote ? 'remote' : 'fixture', requestedProvider: body.provider || body.requestedProvider || 'auto', allowRemote, fetchImpl }); }

module.exports = { ALLOWED_MARKETS, normalizeFeed, runFeedPickPipeline, feedStatus, providersStatus, providersTest, runProvidersDry, fetchRemoteFeed, buildFixtureFeed, dedupKey };
