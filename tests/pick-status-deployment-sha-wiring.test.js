const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { buildPickStatusObservability } = require('../src/operations/pick-status-observability.js');

// Production evidence: /api/operations/pick-status always reports observability.deploymentSha:null.
// Root cause: pick-status-observability.js correctly reads env.BETPRO_DEPLOYMENT_SHA ||
// env.CF_VERSION_METADATA?.id, but wrangler.toml never declared the [version_metadata] binding
// that Cloudflare Workers requires to populate CF_VERSION_METADATA at runtime, and no deploy
// workflow sets BETPRO_DEPLOYMENT_SHA either. So in the real deployed Worker, both sources are
// always undefined and deploymentSha can never be anything but null -- a pure wiring gap, not a
// logic bug in pick-status-observability.js itself.

function versionMetadataSection(config) {
  const match = config.match(/\[version_metadata\]([\s\S]*?)(?=\n\[|$)/);
  return match ? match[1] : null;
}

test('wrangler.toml declares the version_metadata binding so Cloudflare populates a real deploymentSha', () => {
  const config = fs.readFileSync('wrangler.toml', 'utf8');
  const section = versionMetadataSection(config);
  assert.ok(section, 'wrangler.toml must declare [version_metadata] so CF_VERSION_METADATA is populated at runtime');
  assert.match(section, /^\s*binding\s*=\s*["']CF_VERSION_METADATA["']\s*$/m);
});

test('once CF_VERSION_METADATA is bound, buildPickStatusObservability surfaces a real deploymentSha', () => {
  const result = buildPickStatusObservability({}, { CF_VERSION_METADATA: { id: 'a1b2c3d4-real-version-id', tag: '' } });
  assert.equal(result.deploymentSha, 'a1b2c3d4-real-version-id');
});

test('deploymentSha stays null (never fabricated) when no deployment identity source is bound', () => {
  const result = buildPickStatusObservability({}, {});
  assert.equal(result.deploymentSha, null);
});
