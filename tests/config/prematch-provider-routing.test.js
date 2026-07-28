const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { selectProvider } = require('../../src/ingestion/provider-orchestrator');
const scheduler = require('../../src/orchestration/cron-scheduler');

function productionVars() {
  const text = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)\s*=\s*"([^"]*)"$/);
    if (match) vars[match[1]] = match[2];
  }
  return vars;
}

test('production selects The Odds API first and keeps API-Football as bounded fallback', async () => {
  const env = {
    ...productionVars(),
    BETPRO_THE_ODDS_API_KEY: 'odds-key',
    BETPRO_API_FOOTBALL_KEY: 'football-key',
  };
  assert.equal(env.BETPRO_FEED_PROVIDER, 'the-odds-api');
  assert.equal(env.BETPRO_PROVIDER_API_FOOTBALL_DISABLED, 'false');
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS, 'api-football,generic');
  assert.equal(env.BETPRO_PROVIDER_FRESHNESS_SECONDS, '900');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  const selected = await selectProvider(env, 'auto');
  assert.equal(selected?.providerId, 'the-odds-api');
});

test('prematch uses configured API-Football fallback when The Odds API is unavailable', async () => {
  const env = {
    ...productionVars(),
    BETPRO_API_FOOTBALL_KEY: 'football-key',
  };
  const selected = await selectProvider(env, 'auto');
  assert.equal(selected?.providerId, 'api-football');
  assert.equal(selected?.dailyRequestBudget, 7500);
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
});

test('Madrid cadence stays within the governed daily request envelope', () => {
  const env = productionVars();
  const config = scheduler.cadenceConfig(env);
  assert.equal(config.dayIntervalMinutes, 60);
  assert.equal(config.peakIntervalMinutes, 15);
  assert.equal(config.overnightIntervalMinutes, 120);
  const overnightHours = 24 - config.peakEndHour + config.dayStartHour;
  const dayHours = config.peakStartHour - config.dayStartHour;
  const peakHours = config.peakEndHour - config.peakStartHour;
  const slots = (overnightHours * 60 / config.overnightIntervalMinutes)
    + (dayHours * 60 / config.dayIntervalMinutes)
    + (peakHours * 60 / config.peakIntervalMinutes);
  assert.equal(slots, 40);
  assert.ok(slots < 50);
});
