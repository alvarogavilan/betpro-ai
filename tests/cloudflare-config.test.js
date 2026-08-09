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
  assert.equal(vars.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  // 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed
  // this odds-api.io plan only has Bet365 and Winamax FR selected -- requesting names the plan
  // doesn't cover made the whole multi-bookmaker request capability-blocked (real HTTP 403).
  assert.equal(vars.BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS, 'Bet365,Winamax FR');
  assert.equal(vars.BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS, 'Bet365,Winamax FR');
  assert.equal(vars.BETPRO_THE_ODDS_API_MARKETS, 'h2h,totals,btts,spreads');
  assert.equal(vars.BETPRO_AUTO_SETTLEMENT_ENABLED, 'true');
  // 2026-08-03: BETPRO_LIVE_SKIP_PREMATCH_FEED must stay explicitly "false" in git -- keep_vars=true
  // otherwise lets a stale out-of-band Cloudflare value (set during an earlier LIVE-only
  // investigation) silently survive every deploy and force PREMATCH_DISABLED_LIVE_ONLY_ISOLATION.
  assert.equal(vars.BETPRO_LIVE_SKIP_PREMATCH_FEED, 'false');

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
