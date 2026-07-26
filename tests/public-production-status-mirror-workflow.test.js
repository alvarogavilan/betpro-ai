import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const path = new URL('../.github/workflows/public-production-status-mirror.yml', import.meta.url);
const workflow = fs.readFileSync(path, 'utf8');

test('mirror uses only the two public GET status endpoints and no protected credentials', () => {
  assert.match(workflow, /\/api\/operations\/pick-status/);
  assert.match(workflow, /\/api\/marketing\/x\/status/);
  assert.doesNotMatch(workflow, /BETPRO_ADMIN_TOKEN|authorization:|x-admin-token/);
  assert.doesNotMatch(workflow, /--request\s+POST|curl[^\n]+-X\s*POST/);
});

test('mirror updates stable comments on all three operational issues', () => {
  assert.match(workflow, /\[249, 254, 492\]/);
  assert.match(workflow, /betpro-public-production-status-mirror/);
  assert.match(workflow, /issues\.updateComment/);
  assert.match(workflow, /issues\.createComment/);
});

test('mirror also exposes a bounded replaceable status block in each issue body', () => {
  assert.match(workflow, /betpro-public-production-status-body:start/);
  assert.match(workflow, /betpro-public-production-status-body:end/);
  assert.match(workflow, /issues\.get/);
  assert.match(workflow, /issues\.update/);
  assert.match(workflow, /Current redacted production mirror/);
  assert.match(workflow, /contains only bounded public status/);
  assert.doesNotMatch(workflow, /messageId|chatId|candidateId|selection|decimalOdd/);
});

test('mirror runs every fifteen minutes independently of provider watcher concurrency', () => {
  assert.match(workflow, /cron: '3,18,33,48 \* \* \* \*'/);
  assert.match(workflow, /group: betpro-public-production-status-mirror/);
  assert.doesNotMatch(workflow, /group: betpro-production-provider-watch/);
});

test('every material governed pick runtime change triggers an immediate post-merge mirror', () => {
  for (const runtimePath of [
    'src/runtime/worker-router.js',
    'src/orchestration/cron-scheduler.js',
    'src/orchestration/governed-pick-review-cycle.js',
    'src/orchestration/pick-review-handoff.js',
    'src/operations/pick-lane-operational-status.js',
    'src/intelligence/football-library.js',
    'src/intelligence/targeted-live-history.js',
    'src/intelligence/match-dossier.js',
    'src/intelligence/live-radar-bet365-verifier.js',
    'src/intelligence/bet365-live-quote-normalizer.js',
    'src/operations/combination-pick-admin.js',
    'src/operations/combination-review-admin.js',
    'wrangler.toml'
  ]) assert.match(workflow, new RegExp(runtimePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('mirror always uploads bounded public evidence and keeps safety language', () => {
  assert.match(workflow, /public-production-status-summary\.json/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /public GET endpoints/);
  assert.match(workflow, /Verified provider postId present/);
  assert.match(workflow, /Verified private receipt presence/);
});

test('mirror captures curl exit codes and stderr so DNS/TLS/proxy/timeout failures are never silent', () => {
  assert.match(workflow, /public-pick-status\.curlstderr\.txt/);
  assert.match(workflow, /public-x-status\.curlstderr\.txt/);
  assert.match(workflow, /PUBLIC_PICK_CURL_EXIT/);
  assert.match(workflow, /PUBLIC_PICK_TARGET_URL/);
  assert.match(workflow, /networkErrorClass/);
});

test('mirror validates the observability contract as a distinct, always-run step without blocking evidence publication', () => {
  assert.match(workflow, /Validate observability contract/);
  assert.match(workflow, /validate-public-production-status-summary\.mjs/);
  const uploadIndex = workflow.indexOf('Upload public production status evidence');
  const validateIndex = workflow.indexOf('Validate observability contract');
  assert.ok(uploadIndex > -1 && validateIndex > uploadIndex, 'validation must run after evidence is already uploaded');
});
