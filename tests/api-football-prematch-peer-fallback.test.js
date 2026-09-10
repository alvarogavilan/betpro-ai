const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../src/operations/manual-prematch-market-audit.js?bet365Only=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}

// 2026-09-10 (P0, CTO directive, PR #1451 follow-up): the manual full-market audit is no longer
// retired -- #1451 reactivated it as a Bet365-only (no peer bookmakers) full-market audit, and this
// session's clone-first work (bet365-football-raw-mirror.js fallback) means it keeps making real
// progress even when the live odds-api.io catalog call fails. These two tests used to assert the
// OLD retired behavior (BET365_ONLY_MANUAL_PEER_AUDIT_RETIRED, zero network calls, always skipped)
// which #1451 intentionally reversed; updated to assert the real, current behavior instead.

test('manual audit attempts a real Bet365 catalog fetch and falls back honestly, not silently retired', async () => {
  const { initializeState } = await loadAudit();
  let calls = 0;
  const state = await initializeState(
    { LIVE_KV: memoryStore(), BETPRO_ODDS_API_IO_KEY: 'io-key', BETPRO_THE_ODDS_API_KEY: 'peer-key', BETPRO_API_FOOTBALL_KEY: 'football-key' },
    async () => { calls++; throw new Error('odds_api_io_http_429'); },
    Date.parse('2026-09-03T09:00:00Z')
  );
  assert.equal(calls, 1, 'the audit must actually attempt the real live catalog fetch, not skip it outright');
  assert.equal(state.rateLimited, true, 'with nothing in the clone either, the real external rate-limit must be reported honestly, never fabricated');
  assert.deepEqual(state.catalog, []);
  assert.equal(state.cloneFallbackUsed, false);
  assert.equal(state.peerDiscovery.disabled, true);
  assert.equal(state.peerDiscovery.reason, 'BET365_ONLY_FULL_MARKET_INVENTORY');
});

test('manual audit step no longer skips under Bet365-only policy -- it runs for real', async () => {
  const { runManualPrematchAuditStep } = await loadAudit();
  let calls = 0;
  const result = await runManualPrematchAuditStep({
    env: { LIVE_KV: memoryStore(), BETPRO_ODDS_API_IO_KEY: 'io-key' },
    fetchImpl: async () => { calls++; throw new Error('odds_api_io_http_429'); },
    nowMs: Date.parse('2026-09-03T09:00:00Z')
  });
  assert.ok(calls > 0, 'the step must actually attempt real work, not skip unconditionally');
  assert.equal(result.ok, true);
  assert.notEqual(result.state?.preflightBlocker, 'BET365_ONLY_MANUAL_PEER_AUDIT_RETIRED', 'the audit is reactivated -- it must never report itself as retired');
  assert.equal(result.publicStatus.safety.dryRun, true);
  assert.equal(result.publicStatus.safety.humanReviewRequired, true);
});
