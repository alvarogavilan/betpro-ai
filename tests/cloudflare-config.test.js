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
