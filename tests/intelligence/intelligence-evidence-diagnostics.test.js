const test = require('node:test');
const assert = require('node:assert/strict');
const { fixtureDiagnostics } = require('../../src/intelligence/intelligence-evidence-join');

test('reports bounded non-secret fixture diagnostics for unmatched events', () => {
  const rows = [
    {
      fixture: { id: 10, date: '2026-07-14T20:05:00.000Z' },
      teams: { home: { name: 'Besiktas Istanbul' }, away: { name: 'OFK Dynamo Malzenice' } }
    },
    {
      fixture: { id: 11, date: '2026-07-14T22:00:00.000Z' },
      teams: { home: { name: 'Other Home' }, away: { name: 'Other Away' } }
    }
  ];
  const result = fixtureDiagnostics(rows, {
    homeTeam: 'Besiktas',
    awayTeam: 'Malzenice',
    kickoff: '2026-07-14T20:00:00.000Z'
  });
  assert.deepEqual(result.target, {
    homeTeam: 'Besiktas',
    awayTeam: 'Malzenice',
    kickoff: '2026-07-14T20:00:00.000Z'
  });
  assert.equal(result.rowsReceived, 2);
  assert.equal(result.nearestCandidates.length, 2);
  assert.equal(result.nearestCandidates[0].fixtureId, 10);
  assert.equal(result.nearestCandidates[0].kickoffSkewMinutes, 5);
  assert.equal(result.nearestCandidates[0].homeCompatible, true);
  assert.equal(result.nearestCandidates[0].awayCompatible, true);
  assert.equal('apiKey' in result, false);
});
