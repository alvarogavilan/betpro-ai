const test = require('node:test');
const assert = require('node:assert/strict');
const { recentRowsForTeam } = require('../src/intelligence/intelligence-evidence-join');

const env = {
  BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io',
  BETPRO_API_FOOTBALL_KEY: 'test'
};

function completedFixture(id, teamId) {
  return {
    fixture: { id, date: '2026-06-01T18:00:00.000Z', status: { short: 'FT' } },
    teams: { home: { id: teamId }, away: { id: 999 } },
    goals: { home: 2, away: 1 }
  };
}

test('requests completed fixtures before unfiltered recent-form fallbacks', async () => {
  const requested = [];
  const fetchImpl = async url => {
    const params = Object.fromEntries(new URL(url).searchParams);
    requested.push(params);
    // The primary attempt now requests last:20 (HISTORICAL_DEPTH_LIMIT) instead of last:5 --
    // same single request, but it lets summarizeForm compute real 5/10/20-match bands instead
    // of permanently discarding everything beyond the first 5 fixtures.
    const response = params.status === 'FT' && params.last === '20'
      ? [completedFixture(7001, 77)]
      : [];
    return { ok: true, status: 200, json: async () => ({ response }) };
  };

  const fixture = {
    fixture: { date: '2026-07-15T19:00:00.000Z' },
    league: { season: 2026 }
  };
  const result = await recentRowsForTeam(77, fixture, env, fetchImpl);

  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].fixture.id, 7001);
  assert.deepEqual(requested[0], { team: '77', last: '20', status: 'FT' });
  assert.equal(requested.length, 1);
});

test('keeps fail-closed behavior when completed fixtures do not exist', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ response: [] }) });
  const fixture = {
    fixture: { date: '2026-07-15T19:00:00.000Z' },
    league: { season: 2026 }
  };
  const result = await recentRowsForTeam(77, fixture, env, fetchImpl);
  assert.deepEqual(result.rows, []);
  assert.ok(result.attempts.some(attempt => attempt.params.status === 'FT'));
});
