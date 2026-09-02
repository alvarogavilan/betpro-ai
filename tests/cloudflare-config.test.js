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

test('wrangler commits current non-secret governed pick-lane defaults without freezing the complete vars table', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = parseVars(config);

  assert.equal(vars.BETPRO_FEED_PROVIDER, 'the-odds-api');
  assert.equal(vars.BETPRO_FEED_PROVIDER_ENABLED, 'true');
  assert.equal(vars.BETPRO_CRON_ENABLED, 'true');
  assert.equal(vars.BETPRO_CRON_DRY_RUN, 'true');
  assert.equal(vars.BETPRO_LEGACY_CRON_ENABLED, 'false');
  assert.equal(vars.BETPRO_PROVIDER_FRESHNESS_SECONDS, '900');
  assert.equal(vars.BETPRO_HISTORY_DAILY_REQUEST_BUDGET, '25');
  assert.equal(vars.BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED, 'true');
  assert.equal(vars.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE, '25');
  assert.equal(vars.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  assert.equal(vars.BETPRO_LIVE_PRIVATE_REVIEW_LIMIT, '8');
  // Combinations are PREMATCH-only, and PREMATCH acquisition is currently isolated (see
  // BETPRO_LIVE_SKIP_PREMATCH_FEED below), so the automatic combination review cron stays off.
  assert.equal(vars.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED, 'false');
  // Capped at the odds-api.io account's real subscribed plan (issue #837: requesting
  // bookmaker names outside the plan 403s the entire response). The governed >=3-bookmaker
  // gate (src/policy/live-policy.js) is enforced against actual returned quotes, not this
  // request basket, so this is not itself a coverage regression.
  assert.equal(vars.BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS, 'Bet365,Winamax FR');
  assert.equal(vars.BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS, 'Bet365,Winamax FR');
  assert.equal(vars.BETPRO_THE_ODDS_API_MARKETS, 'h2h,totals,btts,spreads');
  assert.equal(vars.BETPRO_AUTO_SETTLEMENT_ENABLED, 'true');
  assert.equal(vars.BETPRO_X_MARKETING_QUEUE_ENABLED, 'true');
  assert.equal(vars.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED, 'true');
  // CEO recovery mode: the existing LIVE-only isolation path is deliberately enabled so
  // PREMATCH acquisition cannot consume the provider capacity reserved for governed LIVE.
  assert.equal(vars.BETPRO_LIVE_SKIP_PREMATCH_FEED, 'true');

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
