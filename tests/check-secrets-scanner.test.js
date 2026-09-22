const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

function runScannerAgainst(files) {
  const dir = mkdtempSync(join(tmpdir(), 'check-secrets-test-'));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  const scriptSrc = readFileSync(join(__dirname, '..', 'scripts', 'check-secrets.mjs'), 'utf8');
  const patched = scriptSrc.replace(
    "execFileSync('git', ['ls-files'], { encoding: 'utf8' })",
    JSON.stringify(Object.keys(files).join('\n'))
  );
  writeFileSync(join(dir, 'check-secrets.mjs'), patched);
  return spawnSync(process.execPath, [join(dir, 'check-secrets.mjs')], { cwd: dir, encoding: 'utf8' });
}

test('the real repository has no committed-secret findings', () => {
  const result = spawnSync(process.execPath, ['scripts/check-secrets.mjs'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('kebab-case fixture literals (readable words, not random entropy) are not flagged', () => {
  const result = runScannerAgainst({
    'fixture.js': [
      "const BETPRO_TELEGRAM_BOT_TOKEN='working-token';",
      "const BETPRO_ALERT_CHAT_ID='alert-chat';",
      "const BETPRO_X_CONSUMER_SECRET='consumer-secret-value-2';"
    ].join('\n')
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('a hash digest stored under a *_SHA256 name is not flagged, but the same value under a *_TOKEN name is', () => {
  const digest = 'a2cadb2b1b386a3fcb0b8289b3612b95f2b83fee67187bada8423e2aba9159fc';
  const safe = runScannerAgainst({ 'hash.js': `const MANUAL_AUDIT_TOKEN_SHA256='${digest}';` });
  assert.equal(safe.status, 0, safe.stdout + safe.stderr);

  const unsafe = runScannerAgainst({ 'hash.js': `const MANUAL_AUDIT_TOKEN='${digest}';` });
  assert.equal(unsafe.status, 1);
  assert.match(unsafe.stderr, /literal secret-like value/);
});

test('a real committed .env file is still flagged, but the standard .env.example/.env.sample/.env.template/.env.dist convention is not', () => {
  const realEnv = runScannerAgainst({ '.env': 'BETPRO_ADMIN_TOKEN=whatever\n' });
  assert.equal(realEnv.status, 1, realEnv.stdout + realEnv.stderr);
  assert.match(realEnv.stderr, /versioned env file/);

  const localEnv = runScannerAgainst({ '.env.local': 'BETPRO_ADMIN_TOKEN=whatever\n' });
  assert.equal(localEnv.status, 1, localEnv.stdout + localEnv.stderr);

  for (const name of ['.env.example', '.env.sample', '.env.template', '.env.dist']) {
    const result = runScannerAgainst({ [name]: 'BETPRO_ADMIN_TOKEN=CHANGE_ME\n' });
    assert.equal(result.status, 0, `${name}: ${result.stdout + result.stderr}`);
  }
});

test('high-entropy real-shaped secrets are still detected', () => {
  const result = runScannerAgainst({
    'suspect.js': [
      "const STRIPE_SECRET_KEY='sk_live_51Hh8x9K3jz9Qm2Pn7Rt5Wv8Xy1Ab4Cd6Ef0Gh2Ij4';",
      "const AWS_SECRET_ACCESS_KEY_TOKEN='wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';",
      "const BETPRO_ALERT_BOT_TOKEN='7738219045:AAHz9k2Lm4Qp8Rv1Ts3Uw5Xy7Za9Bc1De3F';",
      "const GENERIC_PASSWORD='Tr0ub4dor&3xtraLongPass!';"
    ].join('\n')
  });
  assert.equal(result.status, 1);
  const findingLines = result.stderr.split('\n').filter(line => line.startsWith('- '));
  assert.ok(findingLines.length >= 4, result.stderr);
});

// Cloudflare rescue tooling (scripts/cloudflare-rescue.mjs, FASE 11 of the rescue directive)
// depends on this scanner already catching a real CLOUDFLARE_API_TOKEN/CF_*_KEY literal - this
// locks that dependency in rather than assuming the existing cloudflareTokenPattern still works.
test('a literal Cloudflare API token/key assignment is flagged, but the .env.example placeholder is not', () => {
  const flagged = runScannerAgainst({
    'oops.mjs': "const CLOUDFLARE_API_TOKEN='v1Aa2Bb3Cc4Dd5Ee6Ff7Gg8Hh9Ii0JjKkLlMmNnOo';"
  });
  assert.equal(flagged.status, 1, flagged.stdout + flagged.stderr);
  assert.match(flagged.stderr, /literal secret-like value/);

  const placeholder = runScannerAgainst({ '.env.example': 'CLOUDFLARE_API_TOKEN=\nCLOUDFLARE_ACCOUNT_ID=\n' });
  assert.equal(placeholder.status, 0, placeholder.stdout + placeholder.stderr);
});
