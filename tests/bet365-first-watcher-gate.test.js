import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const manualObserverPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const scheduledObserverPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const manualObserver = fs.readFileSync(manualObserverPath, 'utf8');
const scheduledObserver = fs.readFileSync(scheduledObserverPath, 'utf8');
function executable(source){return source.split('\n').filter(line=>!line.trim().startsWith('#')).join('\n');}

test('manual production watcher is observer-only and never bypasses Bet365 through provider execution', () => {
  const active=executable(manualObserver);
  assert.match(active, /workflow_dispatch:/);
  assert.doesNotMatch(active, /schedule:/);
  assert.match(active, /Read persisted production status without provider execution/);
  assert.match(active, /\/api\/operations\/pick-status/);
  assert.match(active, /providerRequestsExecuted:0/);
  assert.match(active, /providerCalls:false/);
  assert.doesNotMatch(active, /readiness\/run|recoveryProbe|select-peer/);
  assert.doesNotMatch(active, /--request POST/);
});

test('observer workflows preserve zero provider effects and mandatory human review', () => {
  const manual=executable(manualObserver),scheduled=executable(scheduledObserver);
  assert.match(manual, /humanReviewRequired:true/);
  assert.match(manual, /externalEffectsExecuted:false/);
  assert.match(manual, /telegram:false/);
  assert.match(manual, /x:false/);
  assert.match(manual, /betting:false/);
  assert.match(manual, /payments:false/);
  assert.match(scheduled, /humanReviewRequired:true/);
  assert.match(scheduled, /providerCalls:false/);
  assert.match(scheduled, /automaticBetting:false/);
  assert.match(scheduled, /payments:false/);
  assert.match(scheduled, /providerRequestsExecuted:0/);
});

test('scheduled production watcher observes the complete governed status without launching providers', () => {
  const active=executable(scheduledObserver);
  assert.match(active, /cron: '7,22,37,52 \* \* \* \*'/);
  assert.match(active, /Read persisted production status without triggering providers/);
  assert.match(active, /Read persisted LIVE matching diagnostics without triggering providers/);
  assert.match(active, /\/api\/operations\/pick-status/);
  assert.match(active, /\/api\/admin\/live\/radar\/matching-diagnostics/);
  assert.doesNotMatch(active, /--request POST/);
});

test('manual and scheduled observers use non-cancelling queues', () => {
  for (const source of [manualObserver,scheduledObserver]) assert.match(source,/cancel-in-progress: false/);
  assert.match(manualObserver,/group: betpro-production-first-pick-manual-observer-v63/);
  assert.match(scheduledObserver,/group: betpro-production-provider-watch/);
  assert.equal(scheduledObserver.includes('cancel-in-progress: true'),false);
});
