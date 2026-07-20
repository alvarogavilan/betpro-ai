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
function uniqueEventsById(events = []) {
  const seen = new Set();
  return (Array.isArray(events) ? events : []).filter(event => {
    const id = clean(event?.id);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
function prioritizedReferenceFallback(sampled = [], consensusDiscovery = null) {
  const ids = (Array.isArray(consensusDiscovery?.failures) ? consensusDiscovery.failures : [])
    .filter(failure => Array.isArray(failure?.bookmakersAvailable) && failure.bookmakersAvailable.some(name => clean(name).toLowerCase() === 'bet365'))
    .map(failure => clean(failure.eventId))
    .filter(Boolean);
  const byId = new Map(sampled.map(event => [clean(event?.id), event]));
  return uniqueEventsById([...ids.map(id => byId.get(id)).filter(Boolean), ...sampled]);
}

async function fetchBet365SeedFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const candidates = Array.isArray(targetEvents) ? targetEvents : [];
  const limit = boundedSeedLimit(env.BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT);
  const sampled = selectSeedProbeEvents(candidates, limit).map(normalizeVerifiedProviderFixture);
  const failures = [];
  let consensusDiscovery = null;

  if (sampled.length) {
    try {
      const consensus = await bet365Adapter.fetchOddsApiIoConsensusFeed({
        ...env,
        BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1',
        BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:String(sampled.length)
      }, fetchImpl, nowMs, sampled);
      consensusDiscovery = consensus.discovery || null;
      if (consensusDiscovery?.rateLimited === true) throw new Error('odds_api_io_http_429');
      const consensusEvents = (Array.isArray(consensus.events) ? consensus.events : []).slice(0, 1).map(event => ({
        ...normalizeVerifiedProviderFixture(event),
        evidenceRole:'BET365_MULTI_BOOKMAKER_SEED'
      }));
      if (consensusEvents.length) {
        return {
          source:'odds-api-io-bet365-seed',
          fetchedAt:new Date(nowMs).toISOString(),
          events:consensusEvents,
          discovery:{
            mode:'bet365_catalog_distributed_multi_bookmaker_consensus',
            candidatesReceived:candidates.length,
            candidatesExamined:Number(consensusDiscovery?.candidatesExamined || 0),
            sampledEventIds:sampled.map(event => event.id),
            eventsAccepted:consensusEvents.length,
            failures,
            consensus:consensusDiscovery,
            distributedCatalogueProbe:true,
            stopsAfterFirstVerifiedEvent:true,
            bet365ReferenceOnly:false,
            minimumBookmakersRequired:3,
            committeeStillRequired:true,
            humanReviewStillRequired:true
          }
        };
      }
    } catch (error) {
      const reason = clean(error?.message || error);
      failures.push({ eventId:null, reason, stage:'MULTI_BOOKMAKER_CONSENSUS' });
      if (reason === 'odds_api_io_http_429') throw error;
    }
  }

  const events = [];
  let referenceFallbackExamined = 0;
  for (const event of prioritizedReferenceFallback(sampled, consensusDiscovery)) {
    referenceFallbackExamined++;
    try {
      const { payload } = await bet365Adapter.fetchBet365Reference(apiKey, event, fetchImpl);
      const odds = bet365Adapter.normalizeMoneyline(event, payload, nowMs);
      if (odds.length) {
        events.push({ ...event, odds, evidenceRole:'BET365_REFERENCE_SEED' });
        break;
      }
      failures.push({ eventId:event.id || null, reason:'BET365_FRESH_MONEYLINE_MISSING', stage:'REFERENCE_FALLBACK' });
    } catch (error) {
      const reason = clean(error?.message || error);
      failures.push({ eventId:event.id || null, reason, stage:'REFERENCE_FALLBACK' });
      if (reason === 'odds_api_io_http_429') throw error;
    }
  }

  return {
    source:'odds-api-io-bet365-seed',
    fetchedAt:new Date(nowMs).toISOString(),
    events,
    discovery:{
      mode:'bet365_reference_seed_after_empty_contextual_discovery',
      candidatesReceived:candidates.length,
      candidatesExamined:Number(consensusDiscovery?.candidatesExamined || 0) + referenceFallbackExamined,
      sampledEventIds:sampled.map(event => event.id),
      eventsAccepted:events.length,
      failures,
      consensus:consensusDiscovery,
      referenceFallbackExamined,
      distributedCatalogueProbe:true,
      stopsAfterFirstVerifiedEvent:true,
      bet365ReferenceOnly:true,
      minimumBookmakersRequired:3,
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
  prioritizedReferenceFallback,
  fetchBet365SeedFeed
};