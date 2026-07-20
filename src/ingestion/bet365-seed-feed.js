const bet365Adapter = require('./odds-api-io-bet365-adapter');

const DEFAULT_SEED_LIMIT = 12;
const MAX_SEED_LIMIT = 12;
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

async function fetchBet365SeedFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const candidates = Array.isArray(targetEvents) ? targetEvents : [];
  const limit = boundedSeedLimit(env.BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT);
  const sampled = selectSeedProbeEvents(candidates, limit);
  const events = [];
  const failures = [];
  let candidatesExamined = 0;

  for (const event of sampled) {
    candidatesExamined++;
    try {
      const { payload } = await bet365Adapter.fetchBet365Reference(apiKey, event, fetchImpl);
      const odds = bet365Adapter.normalizeMoneyline(event, payload, nowMs);
      if (odds.length) {
        events.push({ ...normalizeVerifiedProviderFixture(event), odds, evidenceRole:'BET365_REFERENCE_SEED' });
        break;
      }
      failures.push({ eventId:event.id || null, reason:'BET365_FRESH_MONEYLINE_MISSING' });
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
      candidatesExamined,
      sampledEventIds:sampled.map(event => event.id),
      eventsAccepted:events.length,
      failures,
      distributedCatalogueProbe:true,
      stopsAfterFirstVerifiedEvent:true,
      bet365ReferenceOnly:true,
      committeeStillRequired:true,
      humanReviewStillRequired:true
    }
  };
}

module.exports = {
  DEFAULT_SEED_LIMIT,
  MAX_SEED_LIMIT,
  VERIFIED_PROVIDER_TEAM_NAMES,
  boundedSeedLimit,
  verifiedProviderTeamName,
  normalizeVerifiedProviderFixture,
  selectSeedProbeEvents,
  fetchBet365SeedFeed
};