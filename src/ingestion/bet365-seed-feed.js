const bet365Adapter = require('./odds-api-io-bet365-adapter');

const DEFAULT_SEED_LIMIT = 3;
const MAX_SEED_LIMIT = 5;
const VERIFIED_SEED_CACHE_KEY = 'provider:odds-api-io:bet365-verified-seed:v1';
const VERIFIED_SEED_TTL_MS = 5 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const VERIFIED_PROVIDER_TEAM_NAMES = new Map([
  ['FK Transinvest B', 'Transinvest 2'],
  ['FC Neptunas Klaipeda', 'Neptūną Klaipėda'],
  ['Al Ahed FC', 'Al Ahed']
]);

function clean(value) { return String(value || '').trim(); }
function boundedSeedLimit(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(Math.floor(parsed), MAX_SEED_LIMIT) : DEFAULT_SEED_LIMIT;
}
function store(env = {}) { return env?.LIVE_KV || env?.BETPRO_MEMORY || null; }
function verifiedProviderTeamName(value) {
  const original = clean(value);
  return VERIFIED_PROVIDER_TEAM_NAMES.get(original) || original;
}
function normalizeVerifiedProviderFixture(event = {}) {
  const homeTeam = verifiedProviderTeamName(event.homeTeam || event.home);
  const awayTeam = verifiedProviderTeamName(event.awayTeam || event.away);
  return {
    ...event,
    homeTeam,
    awayTeam,
    providerIdentityNormalization: {
      verified: true,
      source: 'production_artifact_exact_fixture_identity',
      originalHomeTeam: clean(event.homeTeam || event.home) || null,
      originalAwayTeam: clean(event.awayTeam || event.away) || null,
      normalizedHomeTeam: homeTeam || null,
      normalizedAwayTeam: awayTeam || null
    }
  };
}
function selectSeedProbeEvents(events = [], limit = DEFAULT_SEED_LIMIT) {
  const candidates = Array.isArray(events) ? events : [];
  const boundedLimit = Math.max(1, Math.min(MAX_SEED_LIMIT, Number(limit) || DEFAULT_SEED_LIMIT));
  if (candidates.length <= boundedLimit) return candidates.slice();
  if (boundedLimit === 1) return [candidates[0]];
  const selected = [];
  const seen = new Set();
  for (let index = 0; index < boundedLimit; index++) {
    const position = Math.round(index * (candidates.length - 1) / (boundedLimit - 1));
    const event = candidates[position];
    const key = clean(event?.id) || String(position);
    if (event && !seen.has(key)) {
      selected.push(event);
      seen.add(key);
    }
  }
  return selected;
}
function kickoffMs(event = {}) { return Date.parse(event.startsAt || event.kickoff || event.date || ''); }
function quoteIsFresh(quote = {}, nowMs = Date.now()) {
  const timestamp = Date.parse(quote.timestamp || '');
  const ageMs = nowMs - timestamp;
  return clean(quote.bookmaker).toLowerCase() === 'bet365'
    && Number(quote.decimalOdd) > 1
    && Number.isFinite(timestamp)
    && ageMs >= 0
    && ageMs <= MAX_QUOTE_AGE_MS;
}
function cachedSeedEvent(cache = {}, targetEvents = [], nowMs = Date.now()) {
  const verifiedAt = Date.parse(cache?.verifiedAt || '');
  const event = cache?.event;
  const eventId = clean(event?.id);
  const target = (Array.isArray(targetEvents) ? targetEvents : []).find(candidate => clean(candidate?.id) === eventId);
  const kickoff = kickoffMs(event || target || {});
  const untilKickoff = kickoff - nowMs;
  const odds = Array.isArray(event?.odds) ? event.odds.filter(quote => quoteIsFresh(quote, nowMs)) : [];
  if (!eventId || !target || !Number.isFinite(verifiedAt) || nowMs - verifiedAt < 0 || nowMs - verifiedAt > VERIFIED_SEED_TTL_MS) return null;
  if (!Number.isFinite(kickoff) || untilKickoff < 0 || untilKickoff > MAX_PREMATCH_HORIZON_MS || odds.length === 0) return null;
  return { ...normalizeVerifiedProviderFixture({ ...target, ...event }), odds, evidenceRole:'BET365_REFERENCE_SEED' };
}
async function readVerifiedSeedCache(env = {}, targetEvents = [], nowMs = Date.now()) {
  const kv = store(env);
  if (!kv?.get) return null;
  try {
    const raw = await kv.get(VERIFIED_SEED_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return cachedSeedEvent(parsed, targetEvents, nowMs);
  } catch (_) { return null; }
}
async function writeVerifiedSeedCache(env = {}, event = null, nowMs = Date.now()) {
  const kv = store(env);
  const odds = Array.isArray(event?.odds) ? event.odds.filter(quote => quoteIsFresh(quote, nowMs)) : [];
  if (!kv?.put || !clean(event?.id) || odds.length === 0) return false;
  try {
    await kv.put(VERIFIED_SEED_CACHE_KEY, JSON.stringify({
      verifiedAt:new Date(nowMs).toISOString(),
      event:{ ...normalizeVerifiedProviderFixture(event), odds }
    }), { expirationTtl:Math.ceil(VERIFIED_SEED_TTL_MS / 1000) });
    return true;
  } catch (_) { return false; }
}

async function fetchBet365SeedFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const candidates = Array.isArray(targetEvents) ? targetEvents : [];
  const cached = await readVerifiedSeedCache(env, candidates, nowMs);
  if (cached) {
    return {
      source:'odds-api-io-bet365-seed',
      fetchedAt:new Date(nowMs).toISOString(),
      events:[cached],
      discovery:{
        mode:'bet365_verified_capability_seed_reuse',
        candidatesReceived:candidates.length,
        candidatesExamined:0,
        sampledEventIds:[],
        eventsAccepted:1,
        failures:[],
        verifiedSeedCache:{ used:true,eventId:cached.id },
        bet365ReferenceOnly:true,
        committeeStillRequired:true,
        humanReviewStillRequired:true
      }
    };
  }

  const limit = boundedSeedLimit(env.BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT);
  const sampled = selectSeedProbeEvents(candidates, limit);
  const events = [];
  const failures = [];

  for (const event of sampled) {
    try {
      const { payload } = await bet365Adapter.fetchBet365Reference(apiKey, event, fetchImpl);
      const odds = bet365Adapter.normalizeMoneyline(event, payload, nowMs);
      if (odds.length) {
        const accepted = { ...normalizeVerifiedProviderFixture(event), odds, evidenceRole:'BET365_REFERENCE_SEED' };
        events.push(accepted);
        await writeVerifiedSeedCache(env, accepted, nowMs);
      } else failures.push({ eventId:event.id || null, reason:'BET365_FRESH_MONEYLINE_MISSING' });
    } catch (error) {
      const reason = clean(error?.message || error);
      failures.push({ eventId:event.id || null, reason });
      if (reason === 'odds_api_io_http_429') break;
    }
  }

  return {
    source:'odds-api-io-bet365-seed',
    fetchedAt:new Date(nowMs).toISOString(),
    events,
    discovery:{
      mode:'bet365_reference_seed_after_empty_contextual_discovery',
      candidatesReceived:candidates.length,
      candidatesExamined:sampled.length,
      sampledEventIds:sampled.map(event => event.id),
      eventsAccepted:events.length,
      failures,
      verifiedSeedCache:{ used:false,eventId:null },
      bet365ReferenceOnly:true,
      committeeStillRequired:true,
      humanReviewStillRequired:true
    }
  };
}

module.exports = {
  DEFAULT_SEED_LIMIT,
  MAX_SEED_LIMIT,
  VERIFIED_SEED_CACHE_KEY,
  VERIFIED_SEED_TTL_MS,
  VERIFIED_PROVIDER_TEAM_NAMES,
  boundedSeedLimit,
  verifiedProviderTeamName,
  normalizeVerifiedProviderFixture,
  selectSeedProbeEvents,
  cachedSeedEvent,
  readVerifiedSeedCache,
  writeVerifiedSeedCache,
  fetchBet365SeedFeed
};