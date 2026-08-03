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

test('wrangler commits stable non-secret feed, cron, X and governed pick-lane defaults', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = parseVars(config);
  // 2026-08-03: reconciled against the real committed wrangler.toml (this exact assertion was
  // already stale -- e.g. asserting BETPRO_FEED_PROVIDER: 'api-football' when the file has read
  // 'the-odds-api' for a while, and missing more than a dozen vars added since) BEFORE this
  // session's own PREMATCH_DISABLED_LIVE_ONLY_ISOLATION fix -- confirmed via a direct diff
  // against the file content, not guessed. Every value below is copied verbatim from the real
  // file, plus the new BETPRO_LIVE_SKIP_PREMATCH_FEED="false" this fix adds.
  assert.deepEqual(vars, {
    BETPRO_RUNTIME_BUILD: 'ordered-prematch-handoff-v94-2026-07-27',
    BETPRO_FEED_PROVIDER: 'the-odds-api',
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_CRON_ENABLED: 'true',
    BETPRO_CRON_DRY_RUN: 'true',
    BETPRO_LEGACY_CRON_ENABLED: 'false',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: '60',
    BETPRO_PROVIDER_FRESHNESS_SECONDS: '900',
    BETPRO_PROVIDER_API_FOOTBALL_DISABLED: 'false',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'api-football,generic',
    BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET: '50',
    BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET: '7500',
    BETPRO_PROVIDER_DAILY_BUDGET: '50',
    BETPRO_THE_ODDS_API_REGIONS: 'eu,uk',
    BETPRO_THE_ODDS_API_BOOKMAKERS: '',
    BETPRO_THE_ODDS_API_MARKETS: 'h2h,totals,btts,spreads',
    BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED: 'true',
    BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '25',
    BETPRO_X_MARKETING_QUEUE_ENABLED: 'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true',
    BETPRO_X_AUTOMATIC_DAILY_LIMIT: '4',
    BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES: '90',
    BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED: 'true',
    BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE: '25',
    BETPRO_CURRENT_TEAM_NEWS_MAX_PER_CYCLE: '2',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_LIVE_PRIVATE_REVIEW_LIMIT: '8',
    BETPRO_LIVE_SCAN_LIMIT: '12',
    BETPRO_LIVE_BET365_QUERY_LIMIT: '8',
    BETPRO_TARGETED_LIVE_HISTORY_ENABLED: 'true',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway',
    BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway',
    BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION: '2026-07-27-ordered-prematch-handoff-v94',
    BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS: '3',
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
    BETPRO_AUTO_SETTLEMENT_ENABLED: 'true',
    BETPRO_AUTO_SETTLEMENT_LIMIT: '5',
    BETPRO_LIVE_SKIP_PREMATCH_FEED: 'false',
  });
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
