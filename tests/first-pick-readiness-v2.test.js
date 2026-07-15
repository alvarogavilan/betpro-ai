const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function load() { sequence += 1; return import(`../src/operations/first-pick-readiness.js?v3=${sequence}`); }
function completeEnv() {
  return {
    LIVE_KV: {}, BETPRO_ADMIN_TOKEN: 'admin', BETPRO_FEED_PROVIDER: 'api-football', BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_API_FOOTBALL_KEY: 'football-key', BETPRO_ODDS_API_IO_KEY: 'odds-key', BETPRO_CONTEXT_FEED_URL: 'https://context.example.test/feed',
    BETPRO_CONTEXT_ALLOWED_PUBLISHERS: 'official,wire', BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '25', BETPRO_TELEGRAM_ENABLED: 'false',
    BETPRO_X_ENABLED: 'false', BETPRO_BETTING_ENABLED: 'false', BETPRO_PAYMENTS_ENABLED: 'false'
  };
}

test('readiness blocks when mandatory Bet365 contextual feed and history ingestion configuration is missing', async () => {
  const { evaluateFirstPickReadiness } = await load();
  const env = completeEnv();
  delete env.BETPRO_ODDS_API_IO_KEY; delete env.BETPRO_CONTEXT_FEED_URL; delete env.BETPRO_CONTEXT_ALLOWED_PUBLISHERS; delete env.BETPRO_HISTORY_DAILY_REQUEST_BUDGET;
  const result = evaluateFirstPickReadiness(env, {});
  assert.equal(result.ready, false);
  for (const blocker of ['BET365_CREDENTIAL_MISSING','CONTEXT_FEED_URL_MISSING','CONTEXT_FEED_ALLOWLIST_MISSING','HISTORICAL_INGESTION_BUDGET_DISABLED']) assert.ok(result.blockers.includes(blocker));
  assert.equal(result.secretsExposed, false);
});

test('readiness accepts complete safe runtime configuration without calling external providers', async () => {
  const { evaluateFirstPickReadiness } = await load();
  const result = evaluateFirstPickReadiness(completeEnv(), {});
  assert.equal(result.ready, true); assert.deepEqual(result.blockers, []);
  assert.equal(result.checks.bet365CredentialPresent, true); assert.equal(result.checks.contextFeedUrlPresent, true);
  assert.equal(result.checks.contextFeedAllowlistPresent, true); assert.equal(result.checks.historicalIngestionBudgetActive, true);
  assert.equal(result.external.providerCalled, false); assert.equal(result.safety.humanReviewRequired, true);
});