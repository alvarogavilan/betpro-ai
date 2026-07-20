const test = require('node:test');
const assert = require('node:assert/strict');
const { orchestrateProviderFetch, ERRORS, HEALTH } = require('../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

test('classifies the exact API-Football requests-per-minute response as rate limited and activates cooldown', async () => {
  const env = {
    LIVE_KV: new MemoryKV(),
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_KEY: 'present',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?page=1',
    BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET: '5',
    BETPRO_PROVIDER_API_FOOTBALL_FALLBACKS: '',
  };
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      errors: {
        requests: 'Too many requests. You have exceeded the limit of requests per minute of your subscription.'
      },
      response: []
    })
  });

  const result = await orchestrateProviderFetch({
    env,
    requestedProvider: 'api-football',
    allowRemote: true,
    fetchImpl
  });

  assert.equal(result.ok, false);
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].errorType, ERRORS.RATE_LIMITED);
  const apiFootball = result.providerHealth.find(row => row.providerId === 'api-football');
  assert.equal(apiFootball.healthStatus, HEALTH.RATE_LIMITED);
  assert.equal(apiFootball.quota.rateLimits, 1);
  assert.ok(Date.parse(apiFootball.quota.rateLimitedUntil) > Date.now());
});
