const test = require('node:test');
const assert = require('node:assert/strict');
const { orchestrateProviderFetch } = require('../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

test('fallbackUsed stays true after an attempted fallback also fails', async () => {
  const env = {
    LIVE_KV: new MemoryKV(),
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_THE_ODDS_API_KEY: 'present',
    BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'false',
    BETPRO_THE_ODDS_API_URL: 'https://example.test/the-odds-api',
    BETPRO_FEED_PROVIDER_URL: 'https://example.test/generic',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'generic'
  };

  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    return { ok:false, status:500, json:async()=>({}) };
  };

  const result = await orchestrateProviderFetch({
    env,
    requestedProvider:'the-odds-api',
    allowRemote:true,
    fetchImpl
  });

  assert.equal(result.ok, false);
  assert.equal(result.errorType, 'ALL_PROVIDERS_FAILED');
  assert.equal(result.fallbackUsed, true);
  assert.deepEqual(result.attempts.map(attempt => attempt.providerId), ['the-odds-api', 'generic']);
  assert.equal(calls.some(url => url.includes('the-odds-api')), true);
  assert.equal(calls.some(url => url.includes('generic')), true);
});

test('fallbackUsed remains false when no fallback is attempted', async () => {
  const env = {
    LIVE_KV: new MemoryKV(),
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER_URL: 'https://example.test/generic'
  };

  const result = await orchestrateProviderFetch({
    env,
    requestedProvider:'generic',
    allowRemote:true,
    fetchImpl: async () => ({ ok:false, status:500, json:async()=>({}) })
  });

  assert.equal(result.ok, false);
  assert.equal(result.errorType, 'ALL_PROVIDERS_FAILED');
  assert.equal(result.fallbackUsed, false);
  assert.deepEqual(result.attempts.map(attempt => attempt.providerId), ['generic']);
});
