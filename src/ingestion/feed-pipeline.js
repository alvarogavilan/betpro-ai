const { orchestratePickPipeline } = require('../orchestration/pick-pipeline-orchestrator');
const { buildFixtureFeed } = require('./feed-fixtures');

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

function normalizeFeed(raw) {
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
      const normalized = {
        opportunityId: `INGEST-${eventId}-${market}-${selection}-${bookmaker}`.replace(/[^A-Za-z0-9_-]+/g, '-'),
        eventId, sport, competition, startTime: startsAt, kickoff: startsAt,
        homeTeam, awayTeam, market, selection, odd: decimalOdd, entryOdd: decimalOdd, currentOdd: decimalOdd,
        bookmaker, provider: bookmaker, quoteTimestamp, status: 'PRE_MATCH', quoteStatus: 'VERIFICADA',
        radarState: q.radarState || 'OPPORTUNITY', confidence: q.confidence ?? 70, expectedValue: q.expectedValue ?? 4,
        expectedEdge: q.expectedEdge ?? 3, dataQuality: q.dataQuality ?? 75, risk: q.risk ?? 40,
        projectedClosingOdd: q.projectedClosingOdd, fairOdd: q.fairOdd, modelProbabilityPct: q.modelProbabilityPct,
        ruleStatus: q.ruleStatus || 'PASSED', odds: { current: decimalOdd, market: q.marketOdd || decimalOdd, verified: true }
      };
      const key = dedupKey(normalized);
      if (seen.has(key)) { reject(rejected, 'duplicate_opportunity', normalized); continue; }
      seen.add(key); accepted.push(normalized);
    }
  }
  return { accepted, rejected };
}

async function fetchRemoteFeed(env, fetchImpl = fetch) {
  if (!env?.BETPRO_FEED_PROVIDER_URL || !env?.BETPRO_FEED_PROVIDER_ENABLED || env.BETPRO_FEED_PROVIDER_ENABLED !== 'true') {
    throw new Error('remote_provider_not_configured');
  }
  const timeoutMs = Number(env.BETPRO_FEED_TIMEOUT_MS || 3000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(env.BETPRO_FEED_PROVIDER_URL, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`provider_http_${res.status}`);
    const data = await res.json().catch(() => { throw new Error('provider_invalid_json'); });
    if (!data || !Array.isArray(data.events)) throw new Error('provider_invalid_response');
    return { ...data, source: data.source || 'remote' };
  } finally { clearTimeout(timer); }
}

async function getRawFeed({ env = {}, source = 'fixture', fetchImpl } = {}) {
  if (source === 'remote') return fetchRemoteFeed(env, fetchImpl);
  return buildFixtureFeed();
}

async function runFeedPickPipeline({ env = {}, source = 'fixture', fetchImpl } = {}) {
  const fetchedAt = nowIso();
  await audit(env, 'ingestion_started', { source });
  let raw, providerError = null;
  try { raw = await getRawFeed({ env, source, fetchImpl }); }
  catch (e) { providerError = String(e?.message || e); await audit(env, 'provider_error', { source, error: providerError }); raw = { source, fetchedAt, events: [] }; }
  const { accepted, rejected } = normalizeFeed(raw);
  await audit(env, 'data_accepted', { count: accepted.length });
  await audit(env, 'data_discarded', { count: rejected.length, reasons: rejectionReasons(rejected) });
  await audit(env, 'pipeline_execution', { opportunities: accepted.length });
  const pipeline = await orchestratePickPipeline(accepted);
  const result = {
    ok: !providerError, source: raw.source || source, fetchedAt, eventsReceived: Array.isArray(raw.events) ? raw.events.length : 0,
    opportunitiesAccepted: accepted.length, opportunitiesRejected: rejected.length, rejectionReasons: rejectionReasons(rejected),
    bestPick: pipeline.bestPick, picks: pipeline.picks, blocked: pipeline.discarded, metrics: { ...pipeline.metrics, providerError },
    twitterPreview: pipeline.tweetPreview, telegramPreview: pipeline.telegramPreview, dryRun: true, safety: pipeline.safety
  };
  if (env?.LIVE_KV?.put) { try { await env.LIVE_KV.put(CACHE_KEY, JSON.stringify(result), { expirationTtl: 300 }); } catch (e) {} }
  await audit(env, 'final_result', { bestPickId: result.bestPick?.id || null, dryRun: true });
  return result;
}
function rejectionReasons(rejected) { return rejected.reduce((acc, r) => { acc[r.reason] = (acc[r.reason] || 0) + 1; return acc; }, {}); }
async function feedStatus(env = {}) { return { ok: true, sourceDefault: 'fixture', dryRun: true, kvConfigured: !!env.LIVE_KV, remoteConfigured: !!(env.BETPRO_FEED_PROVIDER_URL && env.BETPRO_FEED_PROVIDER_ENABLED === 'true'), allowedMarkets: [...ALLOWED_MARKETS], cacheKey: CACHE_KEY }; }

module.exports = { ALLOWED_MARKETS, normalizeFeed, runFeedPickPipeline, feedStatus, fetchRemoteFeed, buildFixtureFeed, dedupKey };
