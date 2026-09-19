// FASE E evidence: strict config classification, never leaking a value,
// and a real failing case proving the exit-code bug (class/status
// conflation) found while building this is actually fixed.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { classifyConfig, readinessLevels, formatConfigReport } from '../../src/standalone/config-check.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('classifyConfig never includes a raw value, only key names and status booleans', () => {
  const entries = classifyConfig({ BETPRO_ADMIN_TOKEN: 'super-secret-real-value-should-never-leak' });
  const serialized = JSON.stringify(entries);
  assert.equal(serialized.includes('super-secret-real-value-should-never-leak'), false);
});

test('BETPRO_ADMIN_TOKEN missing is classified as REQUIRED and NOT configured', () => {
  const entries = classifyConfig({});
  const token = entries.find((e) => e.key === 'BETPRO_ADMIN_TOKEN');
  assert.equal(token.class, 'REQUIRED');
  assert.equal(token.configured, false);
});

test('the hard-disabled automation flags are always classified DISABLED regardless of their actual value', () => {
  const entries = classifyConfig({ BETPRO_CRON_ENABLED: 'true' }); // even if someone sets it true
  const cron = entries.find((e) => e.key === 'BETPRO_CRON_ENABLED');
  assert.equal(cron.class, 'DISABLED');
});

test('readinessLevels: scanReady requires BOTH admin token AND a provider key; publicationReady is independent and optional', () => {
  assert.equal(readinessLevels({}).scanReady, false);
  assert.equal(readinessLevels({ BETPRO_ADMIN_TOKEN: 'x' }).scanReady, false, 'admin token alone is not enough - no provider key');
  assert.equal(readinessLevels({ BETPRO_ADMIN_TOKEN: 'x', BETPRO_THE_ODDS_API_KEY: 'y' }).scanReady, true);

  const noTelegram = readinessLevels({ BETPRO_ADMIN_TOKEN: 'x', BETPRO_THE_ODDS_API_KEY: 'y' });
  assert.equal(noTelegram.publicationReady, false);
  assert.equal(noTelegram.scanReady, true, 'scanReady must be true even though publicationReady is false - Telegram is optional');

  const withTelegram = readinessLevels({
    BETPRO_ADMIN_TOKEN: 'x',
    BETPRO_THE_ODDS_API_KEY: 'y',
    TELEGRAM_BOT_TOKEN: 'z',
    TELEGRAM_CHAT_ID: 'w',
  });
  assert.equal(withTelegram.publicationReady, true);
});

test('serviceReady is always true once this code is running (it means "the process is alive", not "fully configured")', () => {
  assert.equal(readinessLevels({}).serviceReady, true);
});

test('formatConfigReport never contains "=" followed by a real-looking value (spot-checks the human-readable output too)', () => {
  const report = formatConfigReport({ BETPRO_ADMIN_TOKEN: 'abcdefghijklmnopqrstuvwxyz1234567890' });
  assert.equal(report.includes('abcdefghijklmnopqrstuvwxyz1234567890'), false);
  assert.match(report, /BETPRO_ADMIN_TOKEN: CONFIGURED/);
});

test('the real npm run config:check script: exits 1 when BETPRO_ADMIN_TOKEN is missing', () => {
  assert.throws(() => {
    execFileSync(process.execPath, ['scripts/config-check.mjs'], {
      cwd: REPO_ROOT,
      env: { PATH: process.env.PATH },
      stdio: 'pipe',
    });
  }, (err) => err.status === 1);
});

test('the real npm run config:check script: exits 0 once BETPRO_ADMIN_TOKEN is set, and never echoes the value', () => {
  const secret = 'do-not-leak-this-particular-marker-value-9182736';
  const output = execFileSync(process.execPath, ['scripts/config-check.mjs'], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_ADMIN_TOKEN: secret },
    encoding: 'utf8',
  });
  assert.equal(output.includes(secret), false, 'the real admin token value must never be printed');
  assert.match(output, /BETPRO_ADMIN_TOKEN: CONFIGURED/);
});
