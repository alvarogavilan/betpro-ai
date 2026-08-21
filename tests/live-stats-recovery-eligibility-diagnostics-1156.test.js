const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule() {
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?eligibility1156=${sequence}`);
}

function event(fixtureId, overrides = {}) {
  return {
    fixtureId,
    homeTeam: 'Redacted Home',
    awayTeam: 'Redacted Away',
    minute: 62,
    status: '2H',
    radar: { blockers: [] },
    ...overrides
  };
}

test('diagnostics explain a payload entry that does not map to any event needing stats', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const payloads = {
    999: { odds: 2.1, raw: 'DO_NOT_LEAK_PROVIDER_PAYLOAD' }
  };
  const result = await recoverMatchedFixtureStatistics(
    {},
    { events: [event(101, { statisticsError: 'LIVE_STATS_DEFERRED' })] },
    payloads,
    { requireBet365Match: true }
  );

  assert.equal(result.diagnostics.eventsReceived, 1);
  assert.equal(result.diagnostics.payloadEntries, 1);
  assert.equal(result.diagnostics.payloadEntriesMatchingEventFixtureIds, 0);
  assert.equal(result.diagnostics.needsStatisticsRecovery, 1);
  assert.equal(result.diagnostics.eligibleFixtures, 0);
  assert.deepEqual(result.diagnostics.eligibilityReasons, {
    NO_PAYLOAD_ENTRY: 1,
    STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING: 0,
    ELIGIBLE: 0
  });
  const serialized = JSON.stringify(result.diagnostics);
  assert.doesNotMatch(serialized, /DO_NOT_LEAK_PROVIDER_PAYLOAD|Redacted Home|Redacted Away|2\.1/);
});

test('diagnostics explain when the payload maps but statistics are not marked missing', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const result = await recoverMatchedFixtureStatistics(
    {},
    { events: [event(101)] },
    { 101: { raw: 'DO_NOT_LEAK_MATCHED_PAYLOAD' } },
    { requireBet365Match: true }
  );

  assert.equal(result.diagnostics.eventsReceived, 1);
  assert.equal(result.diagnostics.payloadEntries, 1);
  assert.equal(result.diagnostics.payloadEntriesMatchingEventFixtureIds, 1);
  assert.equal(result.diagnostics.needsStatisticsRecovery, 0);
  assert.equal(result.diagnostics.eligibleFixtures, 0);
  assert.deepEqual(result.diagnostics.eligibilityReasons, {
    NO_PAYLOAD_ENTRY: 0,
    STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING: 1,
    ELIGIBLE: 0
  });
  assert.doesNotMatch(JSON.stringify(result.diagnostics), /DO_NOT_LEAK_MATCHED_PAYLOAD/);
});

test('diagnostics count a payload-bearing deferred-statistics fixture as eligible without changing the gate', async () => {
  const { recoverMatchedFixtureStatistics } = await loadModule();
  const result = await recoverMatchedFixtureStatistics(
    {},
    { events: [event(101, { statisticsError: 'LIVE_STATS_DEFERRED' })] },
    { 101: {} },
    { requireBet365Match: true }
  );

  assert.equal(result.diagnostics.payloadEntriesMatchingEventFixtureIds, 1);
  assert.equal(result.diagnostics.needsStatisticsRecovery, 1);
  assert.equal(result.diagnostics.eligibleFixtures, 1);
  assert.deepEqual(result.diagnostics.eligibilityReasons, {
    NO_PAYLOAD_ENTRY: 0,
    STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING: 0,
    ELIGIBLE: 1
  });
  assert.deepEqual(result.diagnostics.failed, [{ fixtureId: 101, error: 'API_FOOTBALL_KEY_MISSING' }]);
});
