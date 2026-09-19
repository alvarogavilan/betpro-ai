// SportsDataProvider / OddsProvider - the contract any sports-data or odds
// source must satisfy to plug into BetPro without the Core knowing which
// commercial API it is. This is a NEUTRAL STATUS/CAPABILITY layer - it does
// NOT change how odds are fetched, evaluated, or priced (the existing,
// unmodified pipeline in src/ingestion/, src/policy/live-policy.js, etc.
// keeps doing that exactly as before). It exists so the observability
// endpoint (GET /api/admin/system/status) and future provider additions
// have one place to report "am I configured, healthy, rate-limited" -
// without ever fabricating a value when a provider is unavailable.
//
// Bet365 remains the mandatory pricing reference (src/policy/live-policy.js,
// unchanged) - this registry never overrides that policy. It only tracks
// which technical data sources exist and whether they can currently be
// reached, so that a single commercial API disappearing produces
// PROVIDER_UNAVAILABLE instead of silently killing BetPro.
'use strict';

/**
 * @typedef {Object} ProviderCapabilities
 * @property {boolean} [fixtures]
 * @property {boolean} [markets]
 * @property {boolean} [odds]
 * @property {boolean} [statistics]
 * @property {boolean} [history]
 * @property {boolean} [live]
 * @property {boolean} [prematch]
 */

/**
 * @typedef {Object} ProviderStatus
 * @property {string} name
 * @property {boolean} providerConfigured - a key/credential is present
 * @property {boolean} providerHealthy - last known reachability, best-effort
 * @property {ProviderCapabilities} capabilities
 * @property {string|null} lastSuccessfulRequest - ISO timestamp or null
 * @property {boolean} rateLimited
 * @property {boolean|null} quotaAvailable - null when unknown
 */

export const PROVIDER_UNAVAILABLE = 'PROVIDER_UNAVAILABLE';

/**
 * Builds a ProviderStatus record from configuration alone (no network
 * call) - used at startup/status-reporting time. "Healthy" here means
 * "configured and not known to be broken", not "just pinged live" - a real
 * health probe only happens as a side effect of an actual scan cycle
 * (see recordProviderOutcome below), never a background/scheduled ping
 * (that would itself be an unbounded-cost pattern of exactly the kind
 * this migration exists to eliminate).
 *
 * @param {string} name
 * @param {{configured: boolean, capabilities: ProviderCapabilities}} config
 * @returns {ProviderStatus}
 */
export function describeProvider(name, { configured, capabilities = {} }) {
  return {
    name,
    providerConfigured: Boolean(configured),
    providerHealthy: Boolean(configured), // no evidence of failure yet = presumed healthy once configured
    capabilities: Object.freeze({ ...capabilities }),
    lastSuccessfulRequest: null,
    rateLimited: false,
    quotaAvailable: null,
  };
}

/**
 * In-memory, per-process registry of provider status. Never persisted (no
 * write budget consumed), reset on every process start. A scan cycle may
 * call recordProviderOutcome() to update it; nothing here ever invents an
 * outcome - only real cycle results are recorded.
 */
class ProviderRegistry {
  constructor() {
    /** @type {Map<string, ProviderStatus>} */
    this._providers = new Map();
  }

  register(name, status) {
    this._providers.set(name, status);
  }

  /**
   * @param {string} name
   * @param {{ok: boolean, rateLimited?: boolean, quotaAvailable?: boolean, at?: string}} outcome
   */
  recordOutcome(name, outcome) {
    const existing = this._providers.get(name);
    if (!existing) return;
    this._providers.set(name, {
      ...existing,
      providerHealthy: outcome.ok !== false,
      lastSuccessfulRequest: outcome.ok ? outcome.at || new Date().toISOString() : existing.lastSuccessfulRequest,
      rateLimited: Boolean(outcome.rateLimited),
      quotaAvailable: outcome.quotaAvailable === undefined ? existing.quotaAvailable : outcome.quotaAvailable,
    });
  }

  list() {
    return Array.from(this._providers.values());
  }

  get(name) {
    return this._providers.get(name) || null;
  }
}

export { ProviderRegistry };

/**
 * Builds the registry from the current environment's configuration
 * (read-only, no network calls) - the set of technical data sources this
 * deployment COULD use, whether or not each is currently configured.
 * Bet365-only PRICING policy is untouched and lives entirely in
 * src/policy/live-policy.js; this is purely about acquisition-source
 * health/observability.
 *
 * @param {Record<string,string>} env
 */
export function buildProviderRegistryFromEnv(env = {}) {
  const registry = new ProviderRegistry();
  registry.register(
    'the-odds-api',
    describeProvider('the-odds-api', {
      configured: Boolean(env.BETPRO_THE_ODDS_API_KEY),
      capabilities: { odds: true, markets: true, prematch: true },
    })
  );
  registry.register(
    'odds-api-io',
    describeProvider('odds-api-io', {
      configured: Boolean(env.ODDS_API_KEY || env.ODDS_API_IO_KEY),
      capabilities: { odds: true, live: true, prematch: true },
    })
  );
  registry.register(
    'api-football',
    describeProvider('api-football', {
      configured: String(env.BETPRO_PROVIDER_API_FOOTBALL_DISABLED || '').toLowerCase() !== 'true',
      capabilities: { fixtures: true, statistics: true, history: true },
    })
  );
  return registry;
}
