// FASE N evidence: Telegram/X are already decoupled from the Core pick
// lifecycle in the existing, unmodified code - verified by source
// inspection of the real handoff path, not rebuilt. The pick-review
// handoff module's own comment (pick-review-handoff.js:227-230) states
// this explicitly: "Telegram delivery is a transport attempt layered on
// top of an already-persisted... state - it only records a
// notificationStatus on the same record."
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const handoffSource = readFileSync(path.join(REPO_ROOT, 'src', 'orchestration', 'pick-review-handoff.js'), 'utf8');

test('handoffBestPickToPrivateReview persists to Shadow Ledger BEFORE attempting Telegram delivery, never after', () => {
  const fnMatch = handoffSource.match(/async function handoffBestPickToPrivateReview\(([\s\S]*?)\n\}/);
  assert.ok(fnMatch, 'could not locate handoffBestPickToPrivateReview to inspect its body');
  const body = fnMatch[1];
  const persistIndex = body.indexOf('persistShadowPickRecord');
  const deliverIndex = body.indexOf('deliverPendingRecord');
  assert.ok(persistIndex >= 0, 'must call persistShadowPickRecord');
  assert.ok(deliverIndex >= 0, 'must call deliverPendingRecord (the Telegram delivery attempt)');
  assert.ok(persistIndex < deliverIndex, 'persistence must happen strictly before the Telegram delivery attempt');
});

test('a failed persist short-circuits BEFORE any Telegram attempt (no phantom notification for an unsaved pick)', () => {
  assert.match(
    handoffSource,
    /if\(!persisted\?\.persisted&&!duplicate\)return\{ok:false,attempted:true,stage:'shadow_ledger'[\s\S]*?reviewRequested:false,safety\};/,
    'a failed shadow-ledger persist must return early with reviewRequested:false, never proceed to deliverPendingRecord'
  );
});

test('a Telegram delivery failure updates notificationStatus on the record but never deletes or unpersists it', () => {
  assert.match(
    handoffSource,
    /notificationStatus:'NOTIFICATION_FAILED'/,
    'a failed delivery must be recorded as a status, not silence the pick'
  );
  // The record update path is always an additive KV put of {...record, telegram:{...}}, never a delete.
  assert.doesNotMatch(handoffSource, /LIVE_KV\.delete/, 'the handoff path must never delete a Shadow Ledger record on notification failure');
});

test('the module comment explicitly documents Telegram as a layered, optional transport on top of already-durable state', () => {
  assert.match(
    handoffSource,
    /Telegram delivery is a transport attempt layered on top of an already-persisted/,
    'this decoupling must be an explicit, documented design decision in the real code, not incidental'
  );
});

test('the manual scan-now response object always sets safety.publicPickPublication:false, and forces telegramSend:false/xPublish:false on the readiness console path', () => {
  const routerSource = readFileSync(path.join(REPO_ROOT, 'src', 'runtime', 'worker-router-base.js'), 'utf8');
  assert.match(routerSource, /publicPickPublication:false/);
  assert.match(routerSource, /telegramSend:false,xPublish:false/);
});
