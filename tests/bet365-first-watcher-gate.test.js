import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const manualObserverPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const scheduledObserverPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const manualObserver = fs.readFileSync(manualObserverPath, 'utf8');
const scheduledObserver = fs.readFileSync(scheduledObserverPath, 'utf8');

test('manual production watcher is observer-only and never bypasses Bet365 through provider execution', () => {
  assert.match(manualObserver, /workflow_dispatch:/);
  assert.doesNotMatch(manualObserver, /schedule:/);
  assert.match(manualObserver, /Read persisted production status without provider execution/);
  assert.match(manualObserver, /\/api\/operations\/pick-status/);
  assert.match(manualObserver, /providerRequestsExecuted:0/);
  assert.match(manualObserver, /providerCalls:false/);
  assert.doesNotMatch(manualObserver, /readiness\/run|recoveryProbe|select-peer.*--request POST/s);
});

test('observer workflows preserve zero external effects and mandatory human review', () => {
  for (const source of [manualObserver, scheduledObserver]) {
    assert.match(source, /humanReviewRequired:true/);
    assert.match(source, /externalEffectsExecuted:false/);
    assert.match(source, /betting:false/);
    assert.match(source, /payments:false/);
  }
  assert.match(manualObserver, /telegram:false/);
  assert.match(manualObserver, /x:false/);
});

test('scheduled production watcher observes the complete governed status without launching providers', () => {
  assert.match(scheduledObserver, /cron: '7,22,37,52 \* \* \* \*'/);
  assert.match(scheduledObserver, /Read persisted production status without triggering providers/);
  assert.match(scheduledObserver, /Read persisted LIVE matching diagnostics without triggering providers/);
  assert.match(scheduledObserver, /\/api\/operations\/pick-status/);
  assert.match(scheduledObserver, /\/api\/admin\/live\/radar\/matching-diagnostics/);
  assert.doesNotMatch(scheduledObserver, /--request POST .*readiness\/run/s);
});

test('manual and scheduled observers share one non-cancelling production queue', () => {
  for (const source of [manualObserver,scheduledObserver]) {
    assert.match(source,/group: betpro-production-provider-watch|group: betpro-production-first-pick-manual-observer-v63/);
    assert.match(source,/cancel-in-progress: false/);
  }
  assert.equal(scheduledObserver.includes('cancel-in-progress: true'),false);
});