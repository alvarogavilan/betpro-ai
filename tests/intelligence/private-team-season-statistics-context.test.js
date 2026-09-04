import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveTeamSeasonStatistics,
  upsertTeamSeasonStatisticsContext,
  getTeamSeasonStatisticsContext
} from '../../src/intelligence/private-team-season-statistics-context.js';

function kv(seed = {}) { const data = new Map(Object.entries(seed)); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

// Real API-Football v3 /teams/statistics documented response shape -- see this module's own
// header comment for exactly which of these fields are high-confidence vs unverified-against-a-
// live-response.
const realShapedResponse = {
  league: { id: 39, name: 'Premier League', country: 'England', season: 2025 },
  team: { id: 33, name: 'Manchester United' },
  form: 'WWDLW',
  fixtures: {
    played: { home: 10, away: 9, total: 19 },
    wins: { home: 7, away: 4, total: 11 },
    draws: { home: 2, away: 3, total: 5 },
    loses: { home: 1, away: 2, total: 3 }
  },
  goals: {
    for: { total: { home: 20, away: 14, total: 34 }, average: { home: '2.0', away: '1.6', total: '1.8' } },
    against: { total: { home: 8, away: 12, total: 20 }, average: { home: '0.8', away: '1.3', total: '1.1' } }
  },
  biggest: {
    streak: { wins: 5, draws: 2, loses: 1 },
    wins: { home: '5-0', away: '0-3' },
    loses: { home: '0-2', away: '4-0' },
    goals: { for: { home: 5, away: 3 }, against: { home: 2, away: 4 } }
  },
  clean_sheet: { home: 5, away: 3, total: 8 },
  failed_to_score: { home: 1, away: 2, total: 3 },
  penalty: { scored: { total: 4, percentage: '80.00%' }, missed: { total: 1, percentage: '20.00%' }, total: 5 },
  lineups: [{ formation: '4-3-3', played: 12 }, { formation: '4-4-2', played: 7 }],
  cards: {
    yellow: { '0-15': { total: 2, percentage: '10.00%' }, '76-90': { total: 5, percentage: '25.00%' } },
    red: { '76-90': { total: 1, percentage: '50.00%' } }
  }
};

test('deriveTeamSeasonStatistics extracts every documented field defensively, never a bare-coerced fabricated zero', () => {
  const derived = deriveTeamSeasonStatistics(realShapedResponse);
  assert.equal(derived.available, true);
  assert.equal(derived.form, 'WWDLW');
  assert.deepEqual(derived.fixtures.played, { home: 10, away: 9, total: 19 });
  assert.deepEqual(derived.fixtures.wins, { home: 7, away: 4, total: 11 });
  assert.deepEqual(derived.goals.for.total, { home: 20, away: 14, total: 34 });
  assert.deepEqual(derived.goals.for.average, { home: 2, away: 1.6, total: 1.8 });
  assert.deepEqual(derived.goals.against.total, { home: 8, away: 12, total: 20 });
  assert.deepEqual(derived.cleanSheet, { home: 5, away: 3, total: 8 });
  assert.deepEqual(derived.failedToScore, { home: 1, away: 2, total: 3 });
  assert.deepEqual(derived.penalties, { scored: { total: 4, percentage: '80.00%' }, missed: { total: 1, percentage: '20.00%' }, total: 5 });
  assert.deepEqual(derived.biggest.streak, { wins: 5, draws: 2, loses: 1 });
  // Raw provider strings, never parsed into home/away integers (see module comment).
  assert.deepEqual(derived.biggest.wins, { home: '5-0', away: '0-3' });
  assert.deepEqual(derived.biggest.loses, { home: '0-2', away: '4-0' });
  // Generic pass-through over whatever minute-band keys were actually present -- never a
  // hardcoded band list.
  assert.deepEqual(derived.cards.yellow, { '0-15': { total: 2, percentage: '10.00%' }, '76-90': { total: 5, percentage: '25.00%' } });
  assert.deepEqual(derived.cards.red, { '76-90': { total: 1, percentage: '50.00%' } });
  assert.deepEqual(derived.formationUsage, [{ formation: '4-3-3', played: 12 }, { formation: '4-4-2', played: 7 }]);
});

test('a real response missing an entire optional section (e.g. no cards data reported for this competition) degrades that section to null, never a fabricated zero', () => {
  const partial = { ...realShapedResponse, cards: undefined, biggest: undefined, lineups: undefined };
  const derived = deriveTeamSeasonStatistics(partial);
  assert.equal(derived.available, true);
  assert.equal(derived.cards, null);
  assert.equal(derived.biggest, null);
  assert.equal(derived.formationUsage, null);
  // The rest of the real payload is still extracted normally.
  assert.deepEqual(derived.fixtures.played, { home: 10, away: 9, total: 19 });
});

test('a malformed/unexpected real response shape degrades honestly to available:false -- never throws, never fabricates a zero-filled record', () => {
  assert.deepEqual(deriveTeamSeasonStatistics(null), { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' });
  assert.deepEqual(deriveTeamSeasonStatistics(undefined), { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' });
  assert.deepEqual(deriveTeamSeasonStatistics([1, 2, 3]), { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' });
  assert.deepEqual(deriveTeamSeasonStatistics('unexpected string body'), { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' });
  // A real response shape API-Football is NOT documented to ever return for this endpoint (an
  // error envelope with no fixtures block at all) -- still degrades honestly rather than
  // crashing the caller.
  assert.deepEqual(deriveTeamSeasonStatistics({ errors: { team: 'The team field is required.' } }), { available: false, reason: 'UNEXPECTED_RESPONSE_SHAPE' });
});

test('upsertTeamSeasonStatisticsContext + getTeamSeasonStatisticsContext round-trip a real derived record', async () => {
  const env = { LIVE_KV: kv() };
  const upserted = await upsertTeamSeasonStatisticsContext(env, { teamId: 33, leagueId: 39, season: 2025, raw: realShapedResponse, fetchedAt: '2026-09-03T00:00:00Z' });
  assert.equal(upserted.ok, true);
  assert.equal(upserted.value.available, true);

  const read = await getTeamSeasonStatisticsContext(env, 33, { leagueId: 39, season: 2025 });
  assert.equal(read.available, true);
  assert.equal(read.teamId, 'api-football:team:33');
  assert.equal(read.leagueId, 'api-football:league:39');
  assert.equal(read.season, '2025');
  assert.deepEqual(read.fixtures.played, { home: 10, away: 9, total: 19 });
  assert.ok(read.note.includes('unverified against a live response'));

  // A different season for the same team is a genuinely different real record.
  const missingSeason = await getTeamSeasonStatisticsContext(env, 33, { leagueId: 39, season: 2024 });
  assert.equal(missingSeason.available, false);
  assert.equal(missingSeason.reason, 'NOT_YET_BACKFILLED');
});

test('an upsert against a malformed real response is stored honestly as available:false, never a fabricated zero-filled record', async () => {
  const env = { LIVE_KV: kv() };
  const upserted = await upsertTeamSeasonStatisticsContext(env, { teamId: 77, leagueId: 39, season: 2025, raw: { unexpected: 'shape' } });
  assert.equal(upserted.value.available, false);
  assert.equal(upserted.value.reason, 'UNEXPECTED_RESPONSE_SHAPE');
  const read = await getTeamSeasonStatisticsContext(env, 77, { leagueId: 39, season: 2025 });
  assert.equal(read.available, false);
  assert.equal(read.fixtures, undefined);
});

test('missing team/league/season is required, never silently guessed', async () => {
  const env = { LIVE_KV: kv() };
  const noTeam = await upsertTeamSeasonStatisticsContext(env, { leagueId: 39, season: 2025, raw: realShapedResponse });
  assert.equal(noTeam.ok, false);
  assert.equal(noTeam.reason, 'TEAM_LEAGUE_SEASON_REQUIRED');

  const noContext = await getTeamSeasonStatisticsContext(env, null, { leagueId: 39, season: 2025 });
  assert.equal(noContext.available, false);
  assert.equal(noContext.reason, 'TEAM_LEAGUE_SEASON_REQUIRED');
});

test('getTeamSeasonStatisticsContext degrades honestly with no KV store at all', async () => {
  const result = await getTeamSeasonStatisticsContext({}, 33, { leagueId: 39, season: 2025 });
  assert.equal(result.available, false);
  assert.equal(result.reason, 'TEAM_SEASON_STATISTICS_KV_MISSING');
});
