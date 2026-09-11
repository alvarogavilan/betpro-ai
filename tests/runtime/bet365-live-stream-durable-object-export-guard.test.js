const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// P0 2026-09-11: wrangler.toml's [[durable_objects.bindings]] (added once Cloudflare Workers Paid
// and odds-api.io websocket access are both active) will bind Bet365LiveStreamDurableObject
// directly to whatever file wrangler.toml's `main` points to. This repo bumps its live entrypoint
// version file very frequently (v50 through v69 observed in a single day of real production
// history) and each new version is its own file, not automatically inheriting the previous
// version's named exports. If a future entrypoint replaces the current `main` without re-exporting
// this class, the Durable Object binding breaks the entire production deploy the moment it's
// declared -- this test catches that immediately, on whichever entrypoint file is actually live,
// rather than relying on someone remembering a comment.
test('the entrypoint file wrangler.toml currently points to as `main` exports Bet365LiveStreamDurableObject by name', async () => {
  const wranglerToml = fs.readFileSync(path.join(__dirname, '../../wrangler.toml'), 'utf8');
  const match = wranglerToml.match(/^main\s*=\s*"([^"]+)"/m);
  assert.ok(match, 'wrangler.toml must declare a `main` entrypoint');
  const mainPath = path.join(__dirname, '../..', match[1]);
  const mod = await import(`file://${mainPath}`);
  assert.equal(typeof mod.Bet365LiveStreamDurableObject, 'function', `${match[1]} must export Bet365LiveStreamDurableObject by name once the Durable Object binding exists in wrangler.toml`);
});
