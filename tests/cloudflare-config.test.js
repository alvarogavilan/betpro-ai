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

test('wrangler commits only stable non-secret feed defaults', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const vars = parseVars(config);

  assert.deepEqual(vars, {
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?page=1',
    BETPRO_PROVIDER_FRESHNESS_SECONDS: '86400',
    BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '25',
  });
  assert.equal(vars.BETPRO_FEED_PROVIDER_ENABLED, undefined, 'the environment-specific enable flag must be preserved from Cloudflare instead of overwritten on deploy');
  assert.equal(new URL(vars.BETPRO_API_FOOTBALL_URL).pathname, '/odds', 'the committed provider URL must target the stable JSON odds endpoint');
  assert.equal(new URL(vars.BETPRO_API_FOOTBALL_URL).searchParams.has('date'), false, 'date-specific provider URLs must not be committed');
  assert.match(config, /^keep_vars\s*=\s*true\s*$/m, 'keep_vars must stay enabled so existing remote variables and secrets are preserved');
});

test('production deploy command uses the root wrangler config explicitly', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

  assert.equal(pkg.scripts.deploy, 'wrangler deploy --config wrangler.toml');
  assert.match(pkg.scripts.ci, /wrangler deploy --config wrangler\.toml --dry-run/);
});