import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const retiredControllerPath = '.github/workflows/production-public-audit-observer.yml';
const governedObserverPath = '.github/workflows/production-first-pick-hourly-watch.yml';
const fallbackObserverPath = '.github/workflows/manual-production-observer.yml';

const executable = (source) => source
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

test('retired autonomous public-audit controller is not reintroduced', () => {
  assert.equal(fs.existsSync(retiredControllerPath), false);
});

test('current production observers remain manual/read-only after controller retirement', () => {
  for (const path of [governedObserverPath, fallbackObserverPath]) {
    const source = executable(fs.readFileSync(path, 'utf8'));
    assert.match(source, /workflow_dispatch:/);
    assert.doesNotMatch(source, /schedule:/);
    assert.doesNotMatch(source, /--request POST/);
  }
});

test('current observer topology preserves human-review and zero-provider-effect safety', () => {
  const governed = executable(fs.readFileSync(governedObserverPath, 'utf8'));
  const fallback = executable(fs.readFileSync(fallbackObserverPath, 'utf8'));

  assert.match(governed, /humanReviewRequired:true/);
  assert.match(governed, /externalEffectsExecuted:false/);
  assert.match(governed, /telegram:false/);
  assert.match(governed, /x:false/);
  assert.match(governed, /betting:false/);
  assert.match(governed, /payments:false/);

  assert.match(fallback, /readOnly:true/);
  assert.match(fallback, /providerCalls:false/);
  assert.match(fallback, /telegram:false/);
  assert.match(fallback, /xPublish:false/);
  assert.match(fallback, /betting:false/);
  assert.match(fallback, /payments:false/);
});
