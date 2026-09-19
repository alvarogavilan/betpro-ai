#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, basename } from 'node:path';

const trackedFiles = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const textExtensions = new Set([
  '.js', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml', '.toml', '.txt', '.ts', '.tsx', '.jsx', '.html', '.css'
]);

const envFilePattern = /(^|\/)(\.env(?:\..*)?)$/i;
// Standard "safe to commit" env-file naming convention: a template with no
// real values, meant to be copied to .env locally. Exempted from the blanket
// "versioned env file" flag below - but NOT from content scanning (see the
// `!base.startsWith('.env')` exception a few lines down), so a real secret
// accidentally pasted into one of these would still be caught by the normal
// value-pattern detectors. A real .env / .env.local / .env.production etc.
// is still flagged exactly as before - only these specific template suffixes
// are exempt.
const envFileSafeTemplatePattern = /(^|\/)\.env\.(example|sample|template|dist)$/i;
const privateCredentialFilePattern = /(^|\/)(?:id_rsa|id_dsa|id_ecdsa|id_ed25519|.*\.(?:pem|p12|pfx|key))$/i;
const fakeValuePattern = /^(?:example|sample|dummy|fake|test|testing|placeholder|changeme|replace_me|your[_-]?(?:token|key|secret|api[_-]?key)|xxx+|\*+|<[^>]+>)$/i;
const symbolicEnvironmentReferencePattern = /^(?:TEST_ONLY_)?[A-Z][A-Z0-9_]{2,}$/;
const docsOnlyPattern = /^(?:README(?:-.*)?\.md|docs\/.*\.md)$/i;
// This scanner's own test embeds intentionally realistic, high-entropy-shaped
// fake secrets to prove detection still works (see "high-entropy real-shaped
// secrets are still detected"). Those literals are exercised against isolated
// temp-dir sub-scans inside the test itself, never against the real repo, but
// they are still source text in a tracked file, so a whole-repo scan finds them
// verbatim. Excluding this one file is narrower and more honest than loosening
// any detection pattern, which would weaken real-secret detection everywhere.
const secretScannerSelfTestPattern = /(^|\/)tests\/check-secrets-scanner\.test\.js$/;
// Plain-English kebab-case fixture literals (e.g. "working-token", "stale-chat-2"): real
// credentials are opaque random strings, never readable dictionary words joined by hyphens.
const kebabFixtureValuePattern = /^[a-z]+(?:-[a-z]+){1,4}(?:-\d{1,2})?$/;
// Lengths of standard hex-encoded cryptographic digests (md5, sha1, sha224, sha256, sha384, sha512).
const HASH_DIGEST_HEX_LENGTHS = new Set([32, 40, 56, 64, 96, 128]);
const hashDigestNamePattern = /(?:_|^)(?:SHA-?(?:1|224|256|384|512)|MD5|HASH)$/i;
const hexDigestPattern = /^[0-9a-f]+$/i;

const findings = [];

function addFinding(file, line, rule) {
  findings.push({ file, line, rule });
}

function isLikelyFake(value, file) {
  const normalized = value.trim().replace(/^['"]|['"]$/g, '');
  return normalized.length < 12 || fakeValuePattern.test(normalized) ||
    symbolicEnvironmentReferencePattern.test(normalized) ||
    kebabFixtureValuePattern.test(normalized) ||
    (docsOnlyPattern.test(file) && /(?:example|sample|dummy|fake|placeholder|your-|your_|xxxx|\*\*)/i.test(normalized));
}

// A hex digest assigned to a name that declares itself a hash (e.g. TOKEN_SHA256) is a
// one-way fingerprint used to verify a secret, not the secret itself, so it is not a finding.
function isDeclaredHashDigest(name, value) {
  const normalized = value.trim().replace(/^['"]|['"]$/g, '');
  return hashDigestNamePattern.test(String(name || '').trim()) &&
    hexDigestPattern.test(normalized) &&
    HASH_DIGEST_HEX_LENGTHS.has(normalized.length);
}

const assignmentPattern = /\b([A-Z0-9_]*(?:TOKEN|SECRET|API[_-]?KEY|PRIVATE[_-]?KEY|PASSWORD|AUTHORIZATION)[A-Z0-9_-]*)\b\s*[:=]\s*['"]([^'"\n]{8,})['"]/gi;
const authHeaderPattern = /\b(?:authorization|x-api-key|api-key)\b['"]?\s*[:=]\s*['"](Bearer\s+)?([^'"\n]{12,})['"]/gi;
const telegramBotPattern = /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g;
const privateKeyBlockPattern = /-----BEGIN (?:RSA |DSA |EC |OPENSSH |)PRIVATE KEY-----/;
const cloudflareTokenPattern = /\b(?:CF|CLOUDFLARE)[A-Z0-9_]*(?:TOKEN|KEY|SECRET)\b\s*[:=]\s*['"]([^'"\n]{20,})['"]/gi;

for (const file of trackedFiles) {
  const base = basename(file);
  if (envFilePattern.test(file) && !envFileSafeTemplatePattern.test(file)) addFinding(file, 1, 'versioned env file');
  if (privateCredentialFilePattern.test(file)) addFinding(file, 1, 'versioned private credential file');

  const extension = extname(file);
  if (!textExtensions.has(extension) && !base.startsWith('.env')) continue;
  if (secretScannerSelfTestPattern.test(file)) continue;

  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  const lines = content.split(/\r?\n/);
  lines.forEach((lineText, index) => {
    const lineNumber = index + 1;
    const trimmed = lineText.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) return;

    for (const pattern of [assignmentPattern, authHeaderPattern, cloudflareTokenPattern]) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(lineText)) !== null) {
        const name = pattern === assignmentPattern ? match[1] : null;
        const value = match[2] ?? match[1] ?? '';
        if (name && isDeclaredHashDigest(name, value)) continue;
        if (!isLikelyFake(value, file)) addFinding(file, lineNumber, 'literal secret-like value');
      }
    }

    telegramBotPattern.lastIndex = 0;
    if (telegramBotPattern.test(lineText) && !/fake|dummy|example|sample|test/i.test(lineText)) {
      addFinding(file, lineNumber, 'telegram bot token pattern');
    }

    if (privateKeyBlockPattern.test(lineText)) addFinding(file, lineNumber, 'private key block');
  });
}

if (findings.length > 0) {
  console.error('Potential committed secrets found. Values are intentionally redacted:');
  for (const finding of findings) {
    console.error(`- ${finding.file}:${finding.line} (${finding.rule})`);
  }
  process.exit(1);
}

console.log('No committed secret patterns detected.');
