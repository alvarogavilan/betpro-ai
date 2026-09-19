// P0-1 / P0-2 hardening evidence: a scan cycle that hits REQUEST_TIMEOUT_MS
// must (a) really cancel its in-flight outbound call at the network level
// (not just stop waiting for it client-side), (b) never let a new cycle
// start while the timed-out one is still draining, and (c) never let the
// timed-out cycle make a further outbound call once aborted.
//
// Exercises the exact primitives src/standalone/server.js composes
// (runAbortableCycle + beginProviderCallCycle + ScanLock) directly against
// a real local HTTP "slow provider" server, so the abort is proven over a
// real socket - not simulated.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { runAbortableCycle } from '../../src/standalone/abortable-cycle.js';
import { beginProviderCallCycle, ProviderCallBudgetExceededError, ProviderCycleAbortedError } from '../../src/standalone/provider-call-budget.js';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';
import { ScanLock, ScanLockHeldError } from '../../src/standalone/scan-lock.js';

const SLOW_DELAY_MS = 3000;

async function startSlowProviderServer() {
  let aborted = false;
  let respondedFully = false;
  let resolveAborted;
  const abortedPromise = new Promise((resolve) => { resolveAborted = resolve; });
  const server = http.createServer((req, res) => {
    const timer = setTimeout(() => {
      respondedFully = true;
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    }, SLOW_DELAY_MS);
    req.on('aborted', () => {
      aborted = true;
      clearTimeout(timer);
      resolveAborted();
    });
    res.on('close', () => {
      if (!respondedFully) {
        aborted = true;
        resolveAborted();
      }
      clearTimeout(timer);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}/slow`,
    close: () => server.close(),
    wasAborted: () => aborted,
    respondedFully: () => respondedFully,
    // Waits for the server to actually observe the client connection
    // closing (with a short cap, since we always expect this quickly once
    // the client-side AbortController fires) - avoids a race between the
    // client's fetch() rejecting and the server's TCP-level close event.
    waitForAbortObserved: (timeoutMs = 2000) =>
      Promise.race([abortedPromise, new Promise((resolve) => setTimeout(resolve, timeoutMs))]),
  };
}

test('timeout really cancels the in-flight outbound call at the network level (not just client-side abandonment)', async () => {
  const slow = await startSlowProviderServer();
  try {
    const controller = new AbortController();
    const cycle = beginProviderCallCycle({ maxProviderCallsPerCycle: 5, signal: controller.signal });

    const start = Date.now();
    const raced = await runAbortableCycle(
      (signal) => fetch(slow.url, { signal }).then((r) => r.json()),
      { timeoutMs: 200, controller, onTimeout: () => cycle.abort() }
    );
    const elapsedToTimeout = Date.now() - start;

    assert.equal(raced.timedOut, true, 'the cycle should report timedOut after 200ms, not wait for the 3s slow response');
    assert.ok(elapsedToTimeout < 1000, `timeout should fire close to 200ms, took ${elapsedToTimeout}ms`);

    // Drain the background work - this is what a real server would await
    // before releasing the scan lock.
    const drained = await raced.drain;
    assert.equal(drained.ok, false, 'the aborted fetch should reject, not resolve');
    assert.equal(drained.error?.name, 'AbortError');

    cycle.end();

    await slow.waitForAbortObserved();
    assert.equal(slow.respondedFully(), false, 'the slow provider must NOT have been allowed to complete its full 3s response');
    assert.equal(slow.wasAborted(), true, 'the slow provider must observe the connection actually closing - real network-level cancellation, not just the client giving up locally');
  } finally {
    slow.close();
  }
});

test('a second acquire() cannot start while a timed-out cycle is still draining, and succeeds once it settles', async () => {
  const slow = await startSlowProviderServer();
  const store = new SqliteKVNamespace(':memory:');
  const lock = new ScanLock(store, { lockTtlSeconds: 60 });
  try {
    const release1 = await lock.acquire('cycle-1');

    const controller = new AbortController();
    const cycle = beginProviderCallCycle({ maxProviderCallsPerCycle: 5, signal: controller.signal });
    const raced = await runAbortableCycle(
      (signal) => fetch(slow.url, { signal }).then((r) => r.json()),
      { timeoutMs: 150, controller, onTimeout: () => cycle.abort() }
    );
    assert.equal(raced.timedOut, true);

    // The client would get a 504 here - but the lock must still be held.
    await assert.rejects(() => lock.acquire('cycle-2'), ScanLockHeldError, 'a new scan must be blocked while cycle-1 is still draining');

    // Now let cycle-1's background work actually settle, exactly as
    // server.js's raced.drain.finally(() => release()) does.
    await raced.drain;
    cycle.end();
    await release1();

    // Only now may a new cycle begin.
    const release2 = await lock.acquire('cycle-2');
    assert.equal(typeof release2, 'function', 'a new scan should be acquirable once the timed-out cycle has fully drained and released');
    await release2();
  } finally {
    slow.close();
    store.close();
  }
});

test('once a cycle is aborted, a further call through its wrapper is refused before touching the network', async () => {
  const slow = await startSlowProviderServer();
  try {
    const controller = new AbortController();
    const cycle = beginProviderCallCycle({ maxProviderCallsPerCycle: 5, signal: controller.signal });
    cycle.abort();

    const before = Date.now();
    await assert.rejects(() => fetch(slow.url), ProviderCycleAbortedError);
    const elapsed = Date.now() - before;
    assert.ok(elapsed < 200, `a call refused post-abort should fail near-instantly, not wait on the network (took ${elapsed}ms)`);

    cycle.end();
  } finally {
    slow.close();
  }
});

test('beginProviderCallCycle refuses to start a second cycle while one is already active', async () => {
  const controller = new AbortController();
  const cycle = beginProviderCallCycle({ maxProviderCallsPerCycle: 5, signal: controller.signal });
  try {
    assert.throws(
      () => beginProviderCallCycle({ maxProviderCallsPerCycle: 5, signal: controller.signal }),
      /PROVIDER_CYCLE_ALREADY_ACTIVE/
    );
  } finally {
    cycle.end();
  }
  // Once ended, a fresh cycle is fine - proves no leftover contamination.
  const cycle2 = beginProviderCallCycle({ maxProviderCallsPerCycle: 5 });
  assert.equal(cycle2.stats().providerCallsUsed, 0, 'a fresh cycle must start with a clean counter, unaffected by the previous cycle');
  cycle2.end();
});

test('provider call budget is enforced independently per cycle (no cross-cycle leakage)', async () => {
  const slow = await startSlowProviderServer();
  const fastEcho = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end('{}'));
  fastEcho.listen(0, '127.0.0.1');
  await once(fastEcho, 'listening');
  const fastUrl = `http://127.0.0.1:${fastEcho.address().port}/`;
  try {
    const cycleA = beginProviderCallCycle({ maxProviderCallsPerCycle: 2 });
    await fetch(fastUrl);
    await fetch(fastUrl);
    await assert.rejects(() => fetch(fastUrl), ProviderCallBudgetExceededError);
    assert.equal(cycleA.stats().providerCallsUsed, 2);
    cycleA.end();

    // A brand new cycle must not inherit cycleA's exhausted counter.
    const cycleB = beginProviderCallCycle({ maxProviderCallsPerCycle: 2 });
    const res = await fetch(fastUrl);
    assert.equal(res.status, 200, 'cycle B must be able to make calls - its budget is independent of cycle A');
    assert.equal(cycleB.stats().providerCallsUsed, 1);
    cycleB.end();
  } finally {
    slow.close();
    fastEcho.close();
  }
});

test('server.js wires the exact tested primitives (runAbortableCycle + beginProviderCallCycle + drain-before-release), not a divergent copy', async () => {
  // NOTE ON WHAT THIS DOES NOT TEST: an end-to-end HTTP test that forces
  // the real timeout branch through the actual worker.fetch() call is not
  // reliably possible without real provider credentials - without them,
  // the pipeline's REMOTE_NOT_CONFIRMED short-circuit resolves through
  // microtasks only (no real I/O), and Node's event loop always drains
  // pending microtasks before checking any timer, however small - so even
  // BETPRO_REQUEST_TIMEOUT_MS=1 never actually preempts it (observed: both
  // concurrent calls returned 200, not one 504 - this is a timer/microtask
  // ordering fact, not a bug). The tests above prove the real mechanism
  // (runAbortableCycle + beginProviderCallCycle + ScanLock) with a real
  // slow HTTP server and real network-level cancellation. This test closes
  // the remaining gap deterministically: it proves server.js actually
  // composes those exact tested functions, in the required order, rather
  // than a divergent inline copy that the primitive tests above would not
  // catch.
  const fs = await import('node:fs');
  const path = await import('node:path');
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'src', 'standalone', 'server.js'), 'utf8');

  assert.match(source, /import\s*\{\s*runAbortableCycle\s*\}\s*from\s*['"]\.\/abortable-cycle\.js['"]/, 'must import the tested runAbortableCycle, not reimplement timeout racing inline');
  assert.match(source, /import\s*\{\s*beginProviderCallCycle,/, 'must import the tested beginProviderCallCycle');
  assert.match(source, /runAbortableCycle\(\(\)\s*=>\s*worker\.fetch\(request,\s*env,\s*ctx\)/, 'the actual scan-now work must be run through runAbortableCycle');
  assert.match(source, /onTimeout:\s*\(\)\s*=>\s*cycle\.abort\(\)/, 'timeout must call cycle.abort() to stop further outbound calls immediately');
  assert.match(source, /if\s*\(raced\.timedOut\)\s*\{/, 'must branch on the real timedOut result rather than a bespoke race');

  // The critical ordering invariant: within the timedOut branch, release()
  // must only be reachable via raced.drain settling - i.e. there is no
  // `await release()` or bare `release()` call in that branch before the
  // drain wiring. Extract just the timedOut branch body for this check.
  const timedOutBranchMatch = source.match(/if\s*\(raced\.timedOut\)\s*\{([\s\S]*?)\n\s*return jsonResponse\(/);
  assert.ok(timedOutBranchMatch, 'could not locate the timedOut branch body to inspect');
  const branchBody = timedOutBranchMatch[1];
  assert.match(branchBody, /raced\.drain\.then\(/, 'the timedOut branch must chain off raced.drain, not release synchronously');
  assert.match(branchBody, /\.finally\(\(\)\s*=>\s*release\(\)\)/, 'release() must only run once raced.drain has settled (in a .finally on the drain chain)');
  assert.doesNotMatch(branchBody.replace(/raced\.drain\.then\([\s\S]*$/, ''), /release\(\)/, 'release() must not be called before the drain wiring within the timedOut branch');
});
