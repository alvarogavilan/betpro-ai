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

test('explicit primary already RATE_LIMITED enters first healthy configured fallback', async () => {
  const store = new MemoryKV();
  await store.put(quotaKey('the-odds-api'), JSON.stringify({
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
      throw new Error('RATE_LIMITED_PRIMARY_MUST_NOT_BE_CALLED');
    }
    if(String(url).includes('api-sports.io')) {
      return {
        ok:true,
        status:200,
        json:async()=>({
          errors:[],
          paging:{ current:1, total:1 },
          response:[{
            fixture:{ id:1176, date:new Date(Date.now()+60*60*1000).toISOString() },
            league:{ name:'Regression League' },
            teams:{ home:{ name:'Home FC' }, away:{ name:'Away FC' } },
            update:new Date().toISOString(),
            bookmakers:[{
              id:8,
              name:'Bet365',
              bets:[{
                name:'Match Winner',
                values:[
                  { value:'Home FC', odd:'2.00' },
                  { value:'Draw', odd:'3.20' },
                  { value:'Away FC', odd:'3.80' }
                ]
              }]
            }]
          }]
        })
      };
    }
    throw new Error(`UNEXPECTED_FETCH_${url}`);
  };

  const result = await orchestrateProviderFetch({
    env,
    requestedProvider:'the-odds-api',
    allowRemote:true,
    fetchImpl
  });

  assert.equal(result.ok, true);
  assert.equal(result.selectedProvider, 'api-football');
  assert.equal(result.fallbackUsed, true);
  assert.deepEqual(result.attempts.map(attempt => attempt.providerId), ['api-football']);
  assert.equal(calls.some(url => url.includes('the-odds-api')), false);
  assert.equal(calls.some(url => url.includes('api-sports.io')), true);
  const primary = result.providerHealth.find(row => row.providerId === 'the-odds-api');
  assert.equal(primary.healthStatus, HEALTH.RATE_LIMITED);
});
