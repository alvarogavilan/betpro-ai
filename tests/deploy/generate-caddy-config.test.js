import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generate, domainFromPublicBaseUrl, parseArgs } from '../../scripts/generate-caddy-config.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const GENERATED_PATH = path.join(REPO_ROOT, 'deploy', 'caddy', 'generated', 'Caddyfile');

function cleanup() { fs.rmSync(GENERATED_PATH, { force: true }); }

test('domainFromPublicBaseUrl extracts just the hostname from a full https:// URL', () => {
  assert.equal(domainFromPublicBaseUrl('https://betproai.duckdns.org'), 'betproai.duckdns.org');
  assert.equal(domainFromPublicBaseUrl('https://betproai.duckdns.org/some/path'), 'betproai.duckdns.org');
  assert.equal(domainFromPublicBaseUrl(''), null);
  assert.equal(domainFromPublicBaseUrl('not a url'), null);
});

test('parseArgs prefers an explicit --domain over BETPRO_PUBLIC_BASE_URL', () => {
  const original = process.env.BETPRO_PUBLIC_BASE_URL;
  process.env.BETPRO_PUBLIC_BASE_URL = 'https://env-domain.example';
  try {
    const args = parseArgs(['--domain', 'cli-domain.example']);
    assert.equal(args.domain, 'cli-domain.example');
  } finally {
    if (original === undefined) delete process.env.BETPRO_PUBLIC_BASE_URL; else process.env.BETPRO_PUBLIC_BASE_URL = original;
  }
});

test('generate() refuses with a clear error when no domain is available at all', () => {
  assert.throws(() => generate(null), /DOMAIN_REQUIRED/);
  assert.throws(() => generate(''), /DOMAIN_REQUIRED/);
});

test('generate() substitutes {{DOMAIN}} and only exposes the real Telegram webhook path publicly, everything else 404s', () => {
  cleanup();
  try {
    const outputPath = generate('betproai.duckdns.org');
    assert.equal(outputPath, GENERATED_PATH);
    const content = fs.readFileSync(outputPath, 'utf8');
    assert.match(content, /^betproai\.duckdns\.org \{/m);
    assert.equal(content.includes('{{DOMAIN}}'), false);
    assert.match(content, /path \/api\/telegram\/pick-review-webhook/);
    assert.match(content, /respond "not found" 404/, 'every path other than the webhook must stay unreachable from the public internet');
    assert.match(content, /reverse_proxy 127\.0\.0\.1:8787/);
  } finally {
    cleanup();
  }
});
