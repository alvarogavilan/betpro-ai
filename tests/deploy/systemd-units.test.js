import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generate, listTemplates } from '../../scripts/generate-systemd-units.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const TEMPLATE_DIR = path.join(REPO_ROOT, 'deploy', 'systemd');

test('every unit template referenced by scan/watchdog/backup pairs actually exists on disk', () => {
  const expected = [
    'betpro-standalone.service.template',
    'betpro-scan.service.template', 'betpro-scan.timer.template',
    'betpro-watchdog.service.template', 'betpro-watchdog.timer.template',
    'betpro-backup.service.template', 'betpro-backup.timer.template',
    'betpro-rotate-backups.service.template', 'betpro-rotate-backups.timer.template',
  ];
  const actual = listTemplates();
  for (const name of expected) assert.ok(actual.includes(name), `missing template: ${name}`);
});

test('every oneshot service template\'s ExecStart points at a real script that actually exists in this repo', () => {
  for (const templateName of listTemplates()) {
    const content = fs.readFileSync(path.join(TEMPLATE_DIR, templateName), 'utf8');
    const match = content.match(/ExecStart=.*\{\{REPO_ROOT\}\}\/(\S+)/);
    if (!match) continue; // .timer files have no ExecStart
    const scriptRelativePath = match[1];
    assert.ok(fs.existsSync(path.join(REPO_ROOT, scriptRelativePath)), `${templateName} references a script that does not exist: ${scriptRelativePath}`);
  }
});

test('generate() substitutes {{REPO_ROOT}} everywhere and leaves no unresolved placeholder', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'systemd-gen-test-'));
  const fakeRoot = '/opt/betpro-ai-real-install';
  // generate() always writes into deploy/systemd/generated/ next to the real templates - this
  // test only checks the CONTENT is correct, using the real generate() against the real templates.
  const written = generate(fakeRoot);
  try {
    assert.ok(written.length >= 9);
    for (const filePath of written) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(content.includes('{{REPO_ROOT}}'), false, `${filePath} still has an unresolved placeholder`);
      if (content.includes('WorkingDirectory=') || content.includes('ExecStart=')) {
        assert.ok(content.includes(fakeRoot), `${filePath} does not reference the substituted repo root`);
      }
    }
  } finally {
    // Clean up the real generated/ dir this test just wrote to, and the unused tmp dir.
    for (const filePath of written) fs.rmSync(filePath, { force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('betpro-standalone.service uses Restart=on-failure (self-heals a crashed process without needing the watchdog)', () => {
  const content = fs.readFileSync(path.join(TEMPLATE_DIR, 'betpro-standalone.service.template'), 'utf8');
  assert.match(content, /Restart=on-failure/);
});

test('betpro-watchdog.service is deliberately NOT wired to auto-restart the server (most of its checks are not restart-fixable)', () => {
  const content = fs.readFileSync(path.join(TEMPLATE_DIR, 'betpro-watchdog.service.template'), 'utf8');
  assert.equal(/OnFailure=/.test(content), false, 'the watchdog must stay observability-only - see its own template comment for why auto-restart-on-any-check would be wrong');
});
