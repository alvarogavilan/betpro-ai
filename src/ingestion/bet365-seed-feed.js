const bet365Adapter = require('./odds-api-io-bet365-adapter');

const DEFAULT_SEED_LIMIT = 3;
const MAX_SEED_LIMIT = 5;

function clean(value) { return String(value || '').trim(); }
function boundedSeedLimit(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(Math.floor(parsed), MAX_SEED_LIMIT) : DEFAULT_SEED_LIMIT;
}

async function fetchBet365SeedFeed(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const candidates = Array.isArray(targetEvents) ? targetEvents : [];
  const limit = boundedSeedLimit(env.BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT);
  const events = [];
  const failures = [];

  for (const event of candidates.slice(0, limit)) {
    try {
      const { payload } = await bet365Adapter.fetchBet365Reference(apiKey, event, fetchImpl);
      const odds = bet365Adapter.normalizeMoneyline(event, payload, nowMs);
      if (odds.length) events.push({ ...event, odds, evidenceRole:'BET365_REFERENCE_SEED' });
      else failures.push({ eventId:event.id || null, reason:'BET365_FRESH_MONEYLINE_MISSING' });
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
      candidatesExamined:Math.min(candidates.length, limit),
      eventsAccepted:events.length,
      failures,
      bet365ReferenceOnly:true,
      committeeStillRequired:true,
      humanReviewStillRequired:true
    }
  };
}

module.exports = { DEFAULT_SEED_LIMIT, MAX_SEED_LIMIT, boundedSeedLimit, fetchBet365SeedFeed };
