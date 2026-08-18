import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const governedObserverPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const fallbackObserverPath = new URL('../.github/workflows/manual-production-observer.yml', import.meta.url);
const governedObserver = fs.readFileSync(governedObserverPath, 'utf8');
const fallbackObserver = fs.readFileSync(fallbackObserverPath, 'utf8');
function executable(source){return source.split('\n').filter(line=>!line.trim().startsWith('#')).join('\n');}

test('governed production observer is manual-only and never bypasses Bet365 through provider execution', () => {
  const active=executable(governedObserver);
  assert.match(active, /workflow_dispatch:/);
  assert.doesNotMatch(active, /schedule:/);
  assert.match(active, /Read persisted production status without provider execution/);
  assert.match(active, /\/api\/operations\/pick-status/);
  assert.match(active, /providerRequestsExecuted:0/);
  assert.match(active, /providerCalls:false/);
  assert.doesNotMatch(active, /readiness\/run|recoveryProbe|select-peer/);
  assert.doesNotMatch(active, /--request POST/);
});

test('manual production observers preserve zero provider and publication effects', () => {
  const governed=executable(governedObserver),fallback=executable(fallbackObserver);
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
  assert.doesNotMatch(fallback, /--request POST/);
});

test('fallback production observer reads governed status and LIVE diagnostics without launching providers', () => {
  const active=executable(fallbackObserver);
  assert.match(active, /workflow_dispatch:/);
  assert.doesNotMatch(active, /schedule:/);
  assert.match(active, /\/api\/operations\/pick-status/);
  assert.match(active, /\/api\/admin\/live\/radar\/matching-diagnostics/);
  assert.doesNotMatch(active, /readiness\/run|recoveryProbe|select-peer/);
  assert.doesNotMatch(active, /--request POST/);
});

test('observer concurrency matches the zero-schedule manual topology', () => {
  assert.match(governedObserver,/group: betpro-production-first-pick-manual-observer-v63/);
  assert.match(governedObserver,/cancel-in-progress: false/);
  assert.match(fallbackObserver,/group: betpro-manual-production-observer/);
  assert.match(fallbackObserver,/cancel-in-progress: true/);
  for (const source of [governedObserver,fallbackObserver]) {
    const active=executable(source);
    assert.match(active,/workflow_dispatch:/);
    assert.doesNotMatch(active,/schedule:/);
  }
});
