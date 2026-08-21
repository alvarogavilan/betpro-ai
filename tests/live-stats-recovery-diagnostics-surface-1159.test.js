import test from 'node:test';
import assert from 'node:assert/strict';
import { statisticsRecoverySummary } from '../src/operations/live-bet365-matching-diagnostics-admin.js';

test('statistics recovery summary exposes only bounded aggregate eligibility counts', () => {
  const result = {
    matchedStatisticsRecovery: {
      eventsReceived: 4,
      payloadEntries: 1,
      payloadEntriesMatchingEventFixtureIds: 0,
      needsStatisticsRecovery: 4,
      eligibleFixtures: 0,
      eligibilityReasons: {
        NO_PAYLOAD_ENTRY: 4,
        STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING: 0,
        ELIGIBLE: 0
      },
      targetedFixtureIds: ['fixture-secret-123'],
      recoveredFixtureIds: ['fixture-secret-456'],
      failed: [{ fixtureId:'fixture-secret-123',error:'provider-secret-body' }],
      homeTeam: 'Sensitive FC',
      odds: 9.99,
      rawPayload: { secret:'do-not-leak' }
    }
  };

  const summary = statisticsRecoverySummary(result);
  assert.deepEqual(summary, {
    eventsReceived:4,
    payloadEntries:1,
    payloadEntriesMatchingEventFixtureIds:0,
    needsStatisticsRecovery:4,
    eligibleFixtures:0,
    eligibilityReasons:{
      NO_PAYLOAD_ENTRY:4,
      STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING:0,
      ELIGIBLE:0
    }
  });

  const serialized = JSON.stringify(summary);
  for (const forbidden of ['fixture-secret','provider-secret-body','Sensitive FC','9.99','do-not-leak','rawPayload','targetedFixtureIds','failed']) {
    assert.equal(serialized.includes(forbidden), false, `must not expose ${forbidden}`);
  }
});

test('statistics recovery summary defaults missing diagnostics to zero counts', () => {
  assert.deepEqual(statisticsRecoverySummary({}), {
    eventsReceived:0,
    payloadEntries:0,
    payloadEntriesMatchingEventFixtureIds:0,
    needsStatisticsRecovery:0,
    eligibleFixtures:0,
    eligibilityReasons:{
      NO_PAYLOAD_ENTRY:0,
      STATS_ALREADY_PRESENT_OR_NOT_MARKED_MISSING:0,
      ELIGIBLE:0
    }
  });
});
