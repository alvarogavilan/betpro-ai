const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

function sectionForBinding(config, tableName, bindingName) {
  const tablePattern = new RegExp(`\\[\\[${tableName}\\]\\]([\\s\\S]*?)(?=\\n\\[|$)`, 'g');
  for (const match of config.matchAll(tablePattern)) {
    if (new RegExp(`^\\s*binding\\s*=\\s*["']${bindingName}["']\\s*$`, 'm').test(match[1])) return match[1];
  }
  return null;
}

test('wrangler config declares the persistent LIVE_KV binding required by readiness', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const liveKv = sectionForBinding(config, 'kv_namespaces', 'LIVE_KV');
  assert.ok(liveKv, 'wrangler.toml must bind LIVE_KV so Cloudflare can provide persistent readiness audit storage');
});

function parseVars(config) {
  const lines = config.split('\n');
  const start = lines.findIndex((line) => line.trim() === '[vars]');
  if (start === -1) return null;
  const vars = {};
  for (const line of lines.slice(start + 1)) {
    if (/^\s*\[/.test(line)) break;
    const entry = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"([^"]*)"\s*$/);
    if (entry) vars[entry[1]] = entry[2];
  }
  return vars;
}

test('wrangler commits governed non-secret provider, dry-run, review and publication defaults', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = parseVars(config);
  assert.ok(vars, 'wrangler.toml must declare a [vars] table');

  const required = {
    BETPRO_FEED_PROVIDER: 'the-odds-api',
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_CRON_ENABLED: 'true',
    BETPRO_CRON_DRY_RUN: 'true',
    BETPRO_LEGACY_CRON_ENABLED: 'false',
    BETPRO_PROVIDER_FRESHNESS_SECONDS: '900',
    BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '25',
    BETPRO_X_MARKETING_QUEUE_ENABLED: 'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true',
    BETPRO_X_AUTOMATIC_DAILY_LIMIT: '4',
    BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES: '90',
    BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED: 'true',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
  };

  for (const [key, value] of Object.entries(required)) {
    assert.equal(vars[key], value, `${key} must preserve its governed committed default`);
  }

  assert.ok(Number(vars.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE) > 0);
  assert.ok(Number(vars.BETPRO_LIVE_PRIVATE_REVIEW_LIMIT) > 0);
  assert.ok(Number(vars.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET) > 0);
  assert.ok(Number(vars.BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET) > 0);
  assert.match(vars.BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS, /(?:^|,)Bet365(?:,|$)/);
  assert.match(vars.BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS, /(?:^|,)Bet365(?:,|$)/);

  assert.equal(vars.BETPRO_API_FOOTBALL_URL, undefined, 'date-specific provider URLs must not be committed');
  assert.equal(vars.BETPRO_X_CONSUMER_KEY, undefined);
  assert.equal(vars.BETPRO_X_CONSUMER_SECRET, undefined);
  assert.equal(vars.BETPRO_X_ACCESS_TOKEN, undefined);
  assert.equal(vars.BETPRO_X_ACCESS_TOKEN_SECRET, undefined);
  assert.equal(vars.BETPRO_ALERT_BOT_TOKEN, undefined);
  assert.equal(vars.BETPRO_ALERT_CHAT_ID, undefined);
  assert.equal(vars.BETPRO_ADMIN_TOKEN, undefined);
  assert.match(config, /^keep_vars\s*=\s*true\s*$/m, 'keep_vars must stay enabled so existing remote variables and secrets are preserved');
});

test('production deploy command uses the root wrangler config explicitly', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts.deploy, 'wrangler deploy --config wrangler.toml');
  assert.match(pkg.scripts.ci, /wrangler deploy --config wrangler\.toml --dry-run/);
});
