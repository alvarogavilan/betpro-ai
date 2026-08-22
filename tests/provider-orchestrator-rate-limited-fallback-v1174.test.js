const test = require('node:test');
const assert = require('node:assert/strict');
const { orchestrateProviderFetch, HEALTH } = require('../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function quotaKey(providerId){
  return `provider:quota:${new Date().toISOString().slice(0,10)}:${providerId}`;
}

test('fallback routing skips a provider already marked RATE_LIMITED', async () => {
  const store = new MemoryKV();
  await store.put(quotaKey('api-football'), JSON.stringify({
    rateLimitedUntil: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    estimatedCost: 0
  }));

  const env = {
    LIVE_KV: store,
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_THE_ODDS_API_KEY: 'present',
    BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'false',
    BETPRO_THE_ODDS_API_URL: 'https://example.test/the-odds-api',
    BETPRO_API_FOOTBALL_KEY: 'present',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?page=1',
    BETPRO_FEED_PROVIDER_URL: 'https://example.test/generic',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'api-football,generic'
  };

  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if(String(url).includes('the-odds-api')) {
      return { ok:false, status:500, json:async()=>({}) };
    }
    if(String(url).includes('api-sports.io')) {
      throw new Error('RATE_LIMITED_FALLBACK_MUST_NOT_BE_CALLED');
    }
    return {
      ok:true,
      status:200,
      json:async()=>({
        source:'generic',
        fetchedAt:new Date().toISOString(),
        events:[{ id:'g-1', sport:'football', startsAt:new Date(Date.now()+3600000).toISOString(), odds:[] }]
      })
    };
  };

  const result = await orchestrateProviderFetch({
    env,
    requestedProvider:'the-odds-api',
    allowRemote:true,
    fetchImpl
  });

  assert.equal(result.ok, true);
  assert.equal(result.selectedProvider, 'generic');
  assert.equal(result.fallbackUsed, true);
  assert.deepEqual(result.attempts.map(attempt => attempt.providerId), ['the-odds-api', 'generic']);
  assert.equal(calls.some(url => url.includes('api-sports.io')), false);
  const apiFootball = result.providerHealth.find(row => row.providerId === 'api-football');
  assert.equal(apiFootball.healthStatus, HEALTH.RATE_LIMITED);
});
