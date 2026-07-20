const bet365Adapter = require('./odds-api-io-bet365-adapter');

const DEFAULT_SEED_LIMIT = 3;
const MAX_SEED_LIMIT = 5;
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

function blockedConsensusSeed({ nowMs, candidates, boundedCandidates, events, failures, consensusDiscovery }) {
  const reason = consensusDiscovery?.rateLimited ? 'rate_limited' : 'capability_blocked';
  return {
    source:'odds-api-io-bet365-seed',
    fetchedAt:new Date(nowMs).toISOString(),
    events,
    discovery:{
      mode:`bet365_catalog_bounded_consensus_${reason}`,
      candidatesReceived:candidates.length,
      candidatesExamined:boundedCandidates.length,
      eventsAccepted:events.length,
      failures,
      consensus:consensusDiscovery,
      bet365ReferenceOnly:false,
      minimumBookmakersRequired:3,
      committeeStillRequired:true,
      humanReviewStillRequired:true
    }
  };
}

async function fetchBet365SeedFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const candidates = Array.isArray(targetEvents) ? targetEvents : [];
  const limit = boundedSeedLimit(env.BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT);
  const boundedCandidates = candidates.slice(0, limit).map(normalizeVerifiedProviderFixture);
  const events = [];
  const failures = [];
  let consensusDiscovery = null;

  if (boundedCandidates.length) {
    try {
      const consensus = await bet365Adapter.fetchOddsApiIoConsensusFeed(env, fetchImpl, nowMs, boundedCandidates);
      consensusDiscovery = consensus.discovery || null;
      for (const event of Array.isArray(consensus.events) ? consensus.events : []) {
        events.push({ ...normalizeVerifiedProviderFixture(event), evidenceRole:'BET365_MULTI_BOOKMAKER_SEED' });
      }
    } catch (error) {
      const reason = clean(error?.message || error);
      failures.push({ eventId:null, reason, stage:'MULTI_BOOKMAKER_CONSENSUS' });
      if (reason === 'odds_api_io_http_429') {
        consensusDiscovery = { rateLimited:true, capabilityBlocked:false, failures:[{ eventId:null,reason }] };
      } else if (reason === 'odds_api_io_http_403') {
        consensusDiscovery = { rateLimited:false, capabilityBlocked:true, failures:[{ eventId:null,reason }] };
      }
    }
  }

  if (events.length) {
    return {
      source:'odds-api-io-bet365-seed',
      fetchedAt:new Date(nowMs).toISOString(),
      events,
      discovery:{
        mode:'bet365_catalog_bounded_multi_bookmaker_consensus',
        candidatesReceived:candidates.length,
        candidatesExamined:boundedCandidates.length,
        eventsAccepted:events.length,
        failures,
        consensus:consensusDiscovery,
        bet365ReferenceOnly:false,
        minimumBookmakersRequired:3,
        committeeStillRequired:true,
        humanReviewStillRequired:true
      }
    };
  }

  if (consensusDiscovery?.rateLimited || consensusDiscovery?.capabilityBlocked) {
    return blockedConsensusSeed({ nowMs, candidates, boundedCandidates, events, failures, consensusDiscovery });
  }

  for (const event of boundedCandidates) {
    try {
      const { payload } = await bet365Adapter.fetchBet365Reference(apiKey, event, fetchImpl);
      const odds = bet365Adapter.normalizeMoneyline(event, payload, nowMs);
      if (odds.length) events.push({ ...event, odds, evidenceRole:'BET365_REFERENCE_SEED' });
      else failures.push({ eventId:event.id || null, reason:'BET365_FRESH_MONEYLINE_MISSING', stage:'REFERENCE_FALLBACK' });
    } catch (error) {
      const reason = clean(error?.message || error);
      failures.push({ eventId:event.id || null, reason, stage:'REFERENCE_FALLBACK' });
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
      candidatesExamined:boundedCandidates.length,
      eventsAccepted:events.length,
      failures,
      consensus:consensusDiscovery,
      bet365ReferenceOnly:true,
      minimumBookmakersRequired:3,
      committeeStillRequired:true,
      humanReviewStillRequired:true
    }
  };
}

module.exports = { DEFAULT_SEED_LIMIT, MAX_SEED_LIMIT, VERIFIED_PROVIDER_TEAM_NAMES, boundedSeedLimit, verifiedProviderTeamName, normalizeVerifiedProviderFixture, fetchBet365SeedFeed };