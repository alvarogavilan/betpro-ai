// Real, zero-new-provider-cost PREMATCH market funnel telemetry. Reuses data already computed
// by normalizeFeed/buildMarketConsensus/orchestratePickPipeline for the real cycle just run --
// never a new fetch, never fabricated classification. Answers "did a legitimate market die
// because of a normalization/taxonomy bug, or because it is genuinely not modeled yet / lacked
// fresh evidence this cycle" by RE-DERIVING each rejected row's own taxonomy classification
// (ANALYZED_PREMATCH_MARKET_FAMILIES / autoEligibleMarketQuote) directly, rather than trusting
// only the coarse rejection-reason string that was attached at reject-time.
const taxonomy = require('./prematch-market-taxonomy');

const FUNNEL_KV_KEY = 'prematch:market-funnel:last:v1';
const TOP_N = 20;

function text(value) { return String(value ?? '').trim(); }
function finite(value) { const n = Number(value); return Number.isFinite(n) ? n : null; }

// Rejected-row items come from several different call sites in feed-pipeline.js with slightly
// different shapes (some carry {eventId,market,dimensions}, some carry the full normalized
// quote, some carry {event,quote}) -- this extracts whatever real raw-market/dimension info the
// row actually has, never guessing a value that isn't present.
function extractItem(row = {}) { return row.item || {}; }
function rawMarketNameFrom(item = {}) { return text(item.market || item.quote?.market || item.rawMarket || item.family || item.dimensions?.family) || 'UNKNOWN_RAW_MARKET_KEY'; }
function dimensionsFrom(item = {}) {
  if (item.dimensions && typeof item.dimensions === 'object') return item.dimensions;
  return taxonomy.marketDimensions(item);
}

// The single coarse 'market_exploratory_only' rejection reason conflates two genuinely different
// real causes -- this recomputes the real taxonomy classification per row so they can be told
// apart: a raw market name the taxonomy has never heard of at all (UNKNOWN_RAW_MARKET) vs one it
// recognizes and can price/store but that isn't wired into the auto-eligible model gate yet
// (NORMALIZED_ANALYSIS_ONLY, e.g. player props by design). Everything that DOES pass
// auto-eligibility but was rejected anyway (stale quote, incomplete market, etc.) is classified
// by its own real rejection reason instead.
function classifyRejectedRow(row = {}) {
  const item = extractItem(row), rawMarket = rawMarketNameFrom(item), dims = dimensionsFrom(item);
  const family = text(dims.family) || taxonomy.canonicalMarketFamily(rawMarket);
  const analyzed = taxonomy.ANALYZED_PREMATCH_MARKET_FAMILIES.has(family);
  const eligible = analyzed && taxonomy.autoEligibleMarketQuote({ family, period: dims.period, line: dims.line, team: dims.team, player: dims.player, selection: item.selection });
  const state = !analyzed ? 'UNKNOWN_RAW_MARKET' : !eligible ? 'NORMALIZED_ANALYSIS_ONLY' : `AUTO_ELIGIBLE_BUT_${text(row.reason).toUpperCase() || 'UNSPECIFIED'}`;
  return { rawMarket, family, period: dims.period || null, hasLine: dims.line !== null && dims.line !== undefined, hasTeam: Boolean(dims.team), hasPlayer: Boolean(dims.player), reason: text(row.reason) || null, state, eventId: text(item.eventId || item.event?.id) || null };
}

function aggregateByRawMarketAndState(classifiedRows) {
  const byKey = new Map();
  for (const row of classifiedRows) {
    const key = `${row.rawMarket}|${row.state}`;
    if (!byKey.has(key)) byKey.set(key, { rawMarket: row.rawMarket, canonicalFamily: row.family, state: row.state, period: row.period, hasLine: row.hasLine, hasTeam: row.hasTeam, hasPlayer: row.hasPlayer, count: 0, events: new Set(), sampleEventIds: [], reasons: {} });
    const bucket = byKey.get(key);
    bucket.count += 1;
    if (row.eventId) { bucket.events.add(row.eventId); if (bucket.sampleEventIds.length < 5 && !bucket.sampleEventIds.includes(row.eventId)) bucket.sampleEventIds.push(row.eventId); }
    if (row.reason) bucket.reasons[row.reason] = (bucket.reasons[row.reason] || 0) + 1;
  }
  return [...byKey.values()].map(bucket => ({ ...bucket, events: bucket.events.size })).sort((a, b) => b.count - a.count);
}

// accepted/rejected: the real arrays normalizeFeed/buildMarketConsensus already produced this
// cycle. picks/discarded: the real arrays orchestratePickPipeline already produced. No new
// computation of odds/probability/EV happens here -- only re-classification of what already ran.
function buildPrematchMarketFunnel({ eventsReceived = 0, accepted = [], rejected = [], picks = [], discarded = [] } = {}) {
  const classifiedRows = rejected.map(classifyRejectedRow);
  const aggregated = aggregateByRawMarketAndState(classifiedRows);
  const unknown = aggregated.filter(row => row.state === 'UNKNOWN_RAW_MARKET');
  const analysisOnly = aggregated.filter(row => row.state === 'NORMALIZED_ANALYSIS_ONLY');
  const autoEligibleBlocked = aggregated.filter(row => row.state.startsWith('AUTO_ELIGIBLE_BUT_'));

  // "Reached the model" = the item carries a real independent-model or consensus valueLane/EV
  // computation, whether or not it ultimately stayed BLOCKED -- distinguishes "the pipeline
  // evaluated this" from "this never got past ingestion at all".
  const modelEvaluated = [...discarded, ...picks].filter(item => text(item.valueLane) || Number.isFinite(finite(item.expectedValuePct ?? item.expectedValue))).length;
  const positiveEv = [...discarded, ...picks].filter(item => (finite(item.expectedValuePct ?? item.expectedValue) || 0) > 0 && (finite(item.expectedEdgePct ?? item.expectedEdge) || 0) > 0).length;

  return {
    schemaVersion: 1, generatedAt: new Date().toISOString(),
    totals: {
      eventsReceived, acceptedQuotes: accepted.length, rawMarketRowsRejected: rejected.length,
      distinctRawMarketsRejected: new Set(classifiedRows.map(row => row.rawMarket)).size,
      unknownRawMarkets: unknown.reduce((sum, row) => sum + row.count, 0),
      normalizedAnalysisOnly: analysisOnly.reduce((sum, row) => sum + row.count, 0),
      autoEligibleButBlocked: autoEligibleBlocked.reduce((sum, row) => sum + row.count, 0),
      modelEvaluated, positiveEV: positiveEv, pendingHumanReview: picks.length
    },
    topUnknownRawMarkets: unknown.slice(0, TOP_N),
    topAnalysisOnlyMarkets: analysisOnly.slice(0, TOP_N),
    topAutoEligibleBlockedMarkets: autoEligibleBlocked.slice(0, TOP_N)
  };
}

async function writePrematchMarketFunnel(env, funnel) { const kv = env?.LIVE_KV; if (!kv?.put) return false; await kv.put(FUNNEL_KV_KEY, JSON.stringify(funnel), { expirationTtl: 14 * 24 * 60 * 60 }); return true; }
async function readPrematchMarketFunnel(env) { const kv = env?.LIVE_KV; if (!kv?.get) return null; try { const raw = await kv.get(FUNNEL_KV_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } }

module.exports = { FUNNEL_KV_KEY, classifyRejectedRow, aggregateByRawMarketAndState, buildPrematchMarketFunnel, writePrematchMarketFunnel, readPrematchMarketFunnel };
