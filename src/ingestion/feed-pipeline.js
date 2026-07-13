const { orchestratePickPipeline } = require('../orchestration/pick-pipeline-orchestrator');
const { buildFixtureFeed } = require('./feed-fixtures');
const { fetchProviderFeed, providerStatus } = require('./provider-adapters');
const { registry, orchestrateProviderFetch } = require('./provider-orchestrator');

const ALLOWED_MARKETS = new Set(['match_winner', 'total_goals_over_2_5', 'both_teams_to_score']);
const ALLOWED_STATUS = new Set(['scheduled', 'not_started', 'pre_match']);
const CACHE_KEY = 'feed:ingestion:last-preview:v1';

const MARKET_SELECTIONS = Object.freeze({
  match_winner: ['home', 'draw', 'away'],
  total_goals_over_2_5: ['over', 'under'],
  both_teams_to_score: ['yes', 'no']
});
const MIN_VALID_BOOKMAKERS = 3;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_CONSENSUS_STDDEV_PCT = 8;
const MAX_CONSENSUS_RANGE_PCT = 15;

function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
function mean(values) { return values.reduce((sum, value) => sum + value, 0) / (values.length || 1); }
function stddev(values) { const avg = mean(values); return Math.sqrt(mean(values.map(value => (value - avg) ** 2))); }
function canonicalSelection(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/\s+/g, '_');
  const aliases = { h: 'home', home_team: 'home', local: 'home', '1': 'home', d: 'draw', tie: 'draw', x: 'draw', '0': 'draw', a: 'away', away_team: 'away', visitante: 'away', '2': 'away', over_2_5: 'over', over25: 'over', over: 'over', under_2_5: 'under', under25: 'under', under: 'under', btts_yes: 'yes', yes: 'yes', si: 'yes', true: 'yes', btts_no: 'no', no: 'no', false: 'no' };
  return aliases[normalized] || normalized;
}
function consensusKey(item) { return [item.eventId, item.market].map(x => String(x).toLowerCase()).join('|'); }
function quoteAgeMs(quoteTimestamp, nowMs = Date.now()) { return nowMs - Date.parse(quoteTimestamp); }
function buildMarketConsensus(accepted, rejected, nowMs = Date.now()) {
  const output = [];
  const blockedKeys = new Set();
  function addBlocked(item, reason) {
    const key = dedupKey(item);
    if (blockedKeys.has(key)) return;
    blockedKeys.add(key);
    const codes = [...new Set(['MODEL_METRICS_MISSING', 'DEMO_METRICS_BLOCKED', reason.toUpperCase()])];
    output.push({ ...item, radarState: 'BLOCKED', ruleStatus: 'BLOCKED', confidence: 0, expectedValue: 0, expectedEdge: 0, dataQuality: 0, risk: 100, modelProbabilityPct: undefined, fairOdd: undefined, reasonCodes: codes, blockedReasons: codes, metricsSource: { odds: 'provider', modelProbabilityPct: 'missing', confidence: 'missing', expectedValue: 'missing', expectedEdge: 'missing', dataQuality: 'missing', risk: 'missing', mode: 'blocked_market_consensus_' + reason } });
  }
  const grouped = new Map();
  for (const item of accepted) {
    const selections = MARKET_SELECTIONS[item.market];
    if (!selections) { reject(rejected, 'unknown_market', item); continue; }
    const selection = canonicalSelection(item.selection);
    if (!selections.includes(selection)) { reject(rejected, 'market_incomplete', item); continue; }
    const ageMs = quoteAgeMs(item.quoteTimestamp, nowMs);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > MAX_QUOTE_AGE_MS) { reject(rejected, 'stale_quote', item); continue; }
    const normalized = { ...item, selection, quoteAgeMs: ageMs };
    const key = consensusKey(normalized);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(normalized);
  }

  for (const items of grouped.values()) {
    const eventId = items[0].eventId;
    const market = items[0].market;
    const required = MARKET_SELECTIONS[market];
    const byBook = new Map();
    for (const item of items) {
      if (!byBook.has(item.bookmaker)) byBook.set(item.bookmaker, new Map());
      const book = byBook.get(item.bookmaker);
      const existing = book.get(item.selection);
      if (!existing || item.odd > existing.odd) book.set(item.selection, item);
    }
    const validBooks = [];
    for (const [bookmaker, quotes] of byBook.entries()) {
      if (!required.every(selection => quotes.has(selection))) {
        for (const item of quotes.values()) { reject(rejected, 'market_incomplete', item); addBlocked(item, 'market_incomplete'); }
        continue;
      }
      const implied = required.map(selection => 1 / quotes.get(selection).odd);
      const overround = implied.reduce((sum, value) => sum + value, 0);
      if (!Number.isFinite(overround) || overround <= 0) {
        for (const item of quotes.values()) reject(rejected, 'invalid_decimal_odd', item);
        continue;
      }
      validBooks.push({ bookmaker, quotes, overround, noVig: Object.fromEntries(required.map((selection, idx) => [selection, implied[idx] / overround])) });
    }
    if (validBooks.length < MIN_VALID_BOOKMAKERS) {
      for (const item of items) { reject(rejected, 'insufficient_bookmakers', item); addBlocked(item, 'insufficient_bookmakers'); }
      continue;
    }
    for (const selection of required) {
      const probabilities = validBooks.map(book => book.noVig[selection] * 100);
      const consensusProbabilityPct = round2(mean(probabilities));
      const dispersionPct = round2(stddev(probabilities));
      const rangePct = round2(Math.max(...probabilities) - Math.min(...probabilities));
      if (dispersionPct > MAX_CONSENSUS_STDDEV_PCT || rangePct > MAX_CONSENSUS_RANGE_PCT) {
        for (const book of validBooks) { const item = book.quotes.get(selection); reject(rejected, 'unstable_consensus', item); addBlocked(item, 'unstable_consensus'); }
        continue;
      }
      const quotes = validBooks.map(book => book.quotes.get(selection));
      const best = quotes.reduce((max, item) => item.odd > max.odd ? item : max, quotes[0]);
      const bestImpliedPct = round2(100 / best.odd);
      const fairOdd = round2(100 / consensusProbabilityPct);
      const expectedValue = round2(((consensusProbabilityPct / 100) * best.odd - 1) * 100);
      const expectedEdge = round2(consensusProbabilityPct - bestImpliedPct);
      const freshestAgeMs = Math.min(...quotes.map(item => item.quoteAgeMs));
      const oldestAgeMs = Math.max(...quotes.map(item => item.quoteAgeMs));
      const freshnessPenalty = Math.min(25, (oldestAgeMs / MAX_QUOTE_AGE_MS) * 25);
      const stabilityPenalty = Math.min(35, dispersionPct * 3 + rangePct);
      const dataQuality = round2(Math.max(0, Math.min(100, 55 + validBooks.length * 8 - freshnessPenalty - stabilityPenalty)));
      const confidence = round2(Math.max(0, Math.min(100, dataQuality - dispersionPct * 1.5)));
      const risk = round2(Math.max(0, Math.min(100, 100 - confidence + dispersionPct + Math.max(0, -expectedValue))));
      const positive = expectedValue > 0 && expectedEdge > 0;
      const blockCodes = positive ? [] : [expectedValue <= 0 ? 'NON_POSITIVE_EXPECTED_VALUE' : null, expectedEdge <= 0 ? 'NON_POSITIVE_EDGE' : null].filter(Boolean);
      output.push({
        ...best,
        opportunityId: `CONSENSUS-${eventId}-${market}-${selection}`.replace(/[^A-Za-z0-9_-]+/g, '-'),
        selection,
        odd: best.odd,
        entryOdd: best.odd,
        currentOdd: best.odd,
        bookmaker: best.bookmaker,
        provider: best.bookmaker,
        radarState: positive ? 'ANALYZE' : 'BLOCKED',
        ruleStatus: positive ? 'PASSED' : 'BLOCKED',
        modelProbabilityPct: consensusProbabilityPct,
        fairOdd,
        expectedValue,
        expectedEdge,
        confidence,
        dataQuality,
        risk,
        availableOdds: quotes.map(item => ({ bookmaker: item.bookmaker, decimalOdd: item.odd, quoteTimestamp: item.quoteTimestamp, noVigProbabilityPct: round2(validBooks.find(book => book.bookmaker === item.bookmaker).noVig[selection] * 100) })).sort((a, b) => a.bookmaker.localeCompare(b.bookmaker)),
        consensusTrace: { model: 'market-consensus-v1', minValidBookmakers: MIN_VALID_BOOKMAKERS, validBookmakers: validBooks.length, requiredSelections: required, selectionProbabilitiesPct: probabilities.map(round2), consensusProbabilityPct, dispersionPct, rangePct, thresholds: { maxQuoteAgeMs: MAX_QUOTE_AGE_MS, maxStddevPct: MAX_CONSENSUS_STDDEV_PCT, maxRangePct: MAX_CONSENSUS_RANGE_PCT }, quoteAgeMs: { freshest: freshestAgeMs, oldest: oldestAgeMs }, formulas: { noVigProbability: '(1 / decimalOdd) / sum(1 / decimalOdd for complete bookmaker market)', modelProbabilityPct: 'average bookmaker no-vig probability for selection', fairOdd: '100 / modelProbabilityPct', expectedValue: '(modelProbabilityPct / 100 * bestDecimalOdd - 1) * 100', expectedEdge: 'modelProbabilityPct - (100 / bestDecimalOdd)' } },
        reasonCodes: blockCodes,
        blockedReasons: blockCodes,
        metricsSource: { odds: 'provider', modelProbabilityPct: 'market_consensus_no_vig', fairOdd: 'market_consensus_no_vig', expectedValue: 'observable_market_consensus', expectedEdge: 'observable_market_consensus', confidence: 'observable_consensus_stability', dataQuality: 'observable_bookmaker_depth_freshness_stability', risk: 'observable_consensus_stability_value', mode: 'market_consensus_v1' }
      });
    }
  }
  return output;
}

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
      const missingRealMetrics = false;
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
  return { accepted: requireRealMetrics ? buildMarketConsensus(accepted, rejected) : accepted, rejected };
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
  const consensusMetrics = { generated: accepted.filter(item => item.consensusTrace?.model === 'market-consensus-v1').length, blockedInsufficientBookmakers: rejectionReasons(rejected).insufficient_bookmakers || 0, blockedIncompleteMarket: rejectionReasons(rejected).market_incomplete || 0, blockedInvalidOdds: rejectionReasons(rejected).invalid_decimal_odd || 0, blockedStale: rejectionReasons(rejected).stale_quote || 0, blockedUnstableConsensus: rejectionReasons(rejected).unstable_consensus || 0 };
  await audit(env, 'data_accepted', { count: accepted.length });
  await audit(env, 'data_discarded', { count: rejected.length, reasons: rejectionReasons(rejected) });
  await audit(env, 'pipeline_execution', { opportunities: accepted.length });
  const pipeline = await orchestratePickPipeline(accepted);
  const completedAt = nowIso();
  const result = {
    ok: !providerError, source: raw.source || source, fetchedAt, dryRun: true, requestedProvider, selectedProvider: orchestration?.selectedProvider || (source === 'fixture' ? 'fixture' : null), fallbackUsed: !!orchestration?.fallbackUsed, attempts: orchestration?.attempts || [], providerHealth: orchestration?.providerHealth || null, startedAt: fetchedAt, completedAt, durationMs: Date.parse(completedAt) - Date.parse(fetchedAt), quota: orchestration?.providerHealth?.find(p => p.providerId === orchestration?.selectedProvider)?.quota || null, freshness: orchestration?.freshness || null, eventsReceived: Array.isArray(raw.events) ? raw.events.length : 0,
    opportunitiesAccepted: accepted.length, opportunitiesRejected: rejected.length, rejectionReasons: rejectionReasons(rejected),
    bestPick: pipeline.bestPick, picks: pipeline.picks, blocked: pipeline.discarded, metrics: { ...pipeline.metrics, consensus: consensusMetrics, providerError },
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
