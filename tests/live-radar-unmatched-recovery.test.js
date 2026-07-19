const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule() {
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?unmatched=${sequence}`);
}

test('automatic Bet365 mode does not recover statistics for unmatched fixtures', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const base = {
    events: [{
      fixtureId: 123,
      statisticsError: 'LIVE_STATS_EMPTY',
      radar: { blockers: ['LIVE_STATS_MISSING'], recommendedMarkets: [] }
    }]
  };
  let calls = 0;
  const result = await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY: 'test-key' },
    base,
    {},
    {
      requireBet365Match: true,
      statisticsRecoveryLimit: 1,
      fetchImpl: async () => {
        calls += 1;
        throw new Error('unmatched fixture must not call API-Football');
      }
    }
  );

  assert.equal(calls, 0);
  assert.equal(result.diagnostics.attempted, false);
  assert.equal(result.diagnostics.eligibleFixtures, 0);
  assert.deepEqual(result.diagnostics.targetedFixtureIds, []);
  assert.deepEqual(result.events, base.events);
});
