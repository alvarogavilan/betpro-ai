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

test('production reserves API-Football for governed LIVE and selects The Odds API for prematch', async () => {
  const env = {
    ...productionVars(),
    BETPRO_THE_ODDS_API_KEY: 'odds-key',
    BETPRO_API_FOOTBALL_KEY: 'football-key',
  };
  assert.equal(env.BETPRO_FEED_PROVIDER, 'the-odds-api');
  assert.equal(env.BETPRO_PROVIDER_API_FOOTBALL_DISABLED, 'true');
  assert.equal(env.BETPRO_PROVIDER_FRESHNESS_SECONDS, '900');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  const selected = await selectProvider(env, 'auto');
  assert.equal(selected?.providerId, 'the-odds-api');
});

test('prematch does not consume API-Football when The Odds API is unavailable', async () => {
  const env = {
    ...productionVars(),
    BETPRO_API_FOOTBALL_KEY: 'football-key',
  };
  const selected = await selectProvider(env, 'auto');
  assert.equal(selected, null);
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
});

test('Madrid daytime prematch cadence scans every thirty minutes without exceeding the internal daily budget', () => {
  const env = productionVars();
  const config = scheduler.cadenceConfig(env);
  assert.equal(config.dayIntervalMinutes, 30);
  const overnightHours = 24 - config.peakEndHour + config.dayStartHour;
  const dayHours = config.peakStartHour - config.dayStartHour;
  const peakHours = config.peakEndHour - config.peakStartHour;
  const slots = (overnightHours * 60 / config.overnightIntervalMinutes)
    + (dayHours * 60 / config.dayIntervalMinutes)
    + (peakHours * 60 / config.peakIntervalMinutes);
  assert.equal(slots, 47);
  assert.ok(slots < 50);
});
