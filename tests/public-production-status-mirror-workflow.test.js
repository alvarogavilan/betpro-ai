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

test('mirror always uploads bounded public evidence and keeps safety language', () => {
  assert.match(workflow, /public-production-status-summary\.json/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /public GET endpoints/);
  assert.match(workflow, /Verified provider postId present/);
  assert.match(workflow, /Verified private receipt presence/);
});
