import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRealPlayerPropQuote, recentCountsForMetric, exposureFromStreak } from '../../src/intelligence/player-prop-real-evaluation.js';
import { ingestRoster, ingestSeasonFixtures, ingestFixturePlayers } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
const fixtureRow = (id, date) => ({ fixture: { id, date, status: { short: 'FT' } }, league: { id: 1, name: 'League', country: 'World', season: 2026 }, teams: { home: { id: 1, name: 'Home FC' }, away: { id: 2, name: 'Away FC' } }, goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } } });
const playersRow = (playerId, name, minutes, shotsOn, shotsTotalExtra = 2) => [{ team: { id: 1, name: 'Home FC' }, players: [{ player: { id: playerId, name }, statistics: [{ games: { minutes, rating: '7.1' }, shots: { total: shotsOn + shotsTotalExtra, on: shotsOn }, goals: { total: 0, assists: 0 }, tackles: { total: 1, blocks: 0, interceptions: 0 }, fouls: { drawn: 0, committed: 0 }, cards: { yellow: 0, red: 0 } }] }] }];

async function seedRealPlayerHistory(env) {
  await ingestRoster(env, { teamId: 1, season: 'current', team: { id: 1, name: 'Home FC' }, players: [{ player: { id: 10, name: 'Lionel Messi', firstname: 'Lionel', lastname: 'Messi' } }] });
  await ingestRoster(env, { teamId: 2, season: 'current', team: { id: 2, name: 'Away FC' }, players: [{ player: { id: 20, name: 'Luis Diaz', firstname: 'Luis', lastname: 'Diaz' } }] });
  const fixtures = [101, 102, 103, 104, 105].map((id, index) => fixtureRow(id, `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`));
  await ingestSeasonFixtures(env, fixtures, { leagueId: 1, season: 2026 });
  for (const id of [101, 102, 103, 104, 105]) await ingestFixturePlayers(env, id, playersRow(10, 'Lionel Messi', 85, 3), { source: 'test' });
}

function realQuote(overrides = {}) {
  return { bookmaker: 'Bet365', player: 'L. Messi', metric: 'PLAYER_SHOTS_ON_TARGET', metricLabel: 'Shots on Target', line: 0.5, selection: 'over', decimalOdd: 1.5, timestamp: new Date().toISOString(), ageSeconds: 30, ...overrides };
}

test('recentCountsForMetric and exposureFromStreak compute real per-match rates, never fabricated', () => {
  const streak = { matches: [{ minutes: 90, shotsOn: 4 }, { minutes: 45, shotsOn: 2 }, { minutes: null, shotsOn: 1 }] };
  const counts = recentCountsForMetric(streak, 'PLAYER_SHOTS_ON_TARGET');
  assert.deepEqual(counts, [4, 2, 1], 'a match with a real count but no real minutes is still a real observed count');
  const { expectedMinutes, per90 } = exposureFromStreak(streak, 'PLAYER_SHOTS_ON_TARGET');
  assert.equal(expectedMinutes, 67.5);
  assert.ok(Math.abs(per90 - ((4 + 2) / (90 + 45) * 90)) < 1e-9, 'per90 must only use rows with real minutes, matching the real observed rate');
});

test('evaluateRealPlayerPropQuote joins identity + real history + the evaluation model end to end and can reach a real positive verdict', async () => {
  const env = { LIVE_KV: kv() };
  await seedRealPlayerHistory(env);
  const result = await evaluateRealPlayerPropQuote(env, { homeTeamId: 1, awayTeamId: 2 }, realQuote());
  assert.equal(result.ok, true);
  assert.equal(result.identity.playerId, 'api-football:player:10');
  assert.equal(result.identity.matchStrategy, 'SURNAME_AND_FIRST_INITIAL');
  assert.equal(result.streak.matchesFound, 5);
  assert.equal(result.evaluation.recent.counts.length, 5);
  assert.equal(result.evaluation.recent.counts.every((c) => c === 3), true);
  assert.ok(result.evaluation.exposure.expectedMinutes > 0);
  assert.ok(result.evaluation.exposure.per90 > 0);
  assert.equal(result.evaluation.recommendationEligible, true, `expected a clean positive verdict from an overwhelming real sample; blockers: ${result.evaluation.blockers.join(',')}`);
  assert.equal(result.committeeApproved, true);
});

test('fails closed with a distinct reason when the Bet365 label cannot be resolved to a real player -- never guesses', async () => {
  const env = { LIVE_KV: kv() };
  await seedRealPlayerHistory(env);
  const result = await evaluateRealPlayerPropQuote(env, { homeTeamId: 1, awayTeamId: 2 }, realQuote({ player: 'Someone Unrelated' }));
  assert.equal(result.ok, false);
  assert.equal(result.stage, 'identity');
  assert.equal(result.reason, 'NO_MATCH');
});

test('fails closed with a distinct reason when the resolved player has no real ingested match history yet', async () => {
  const env = { LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: 'current', team: { id: 1, name: 'Home FC' }, players: [{ player: { id: 10, name: 'Lionel Messi', firstname: 'Lionel', lastname: 'Messi' } }] });
  await ingestRoster(env, { teamId: 2, season: 'current', team: { id: 2, name: 'Away FC' }, players: [{ player: { id: 20, name: 'Luis Diaz', firstname: 'Luis', lastname: 'Diaz' } }] });
  const result = await evaluateRealPlayerPropQuote(env, { homeTeamId: 1, awayTeamId: 2 }, realQuote());
  assert.equal(result.ok, false);
  assert.equal(result.stage, 'history');
});

test('rejects an unsupported real-history field (goalkeeper saves) rather than inventing zero counts', async () => {
  const env = { LIVE_KV: kv() };
  await seedRealPlayerHistory(env);
  const result = await evaluateRealPlayerPropQuote(env, { homeTeamId: 1, awayTeamId: 2 }, realQuote({ metric: 'GOALKEEPER_SAVES' }));
  assert.equal(result.ok, false);
  assert.equal(result.stage, 'history');
  assert.equal(result.reason, 'UNSUPPORTED_REAL_HISTORY_FIELD');
});

test('a genuinely thin real sample still runs, but the evaluation model itself blocks on insufficient sample -- never lowered to force a pick', async () => {
  const env = { LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: 'current', team: { id: 1, name: 'Home FC' }, players: [{ player: { id: 10, name: 'Lionel Messi', firstname: 'Lionel', lastname: 'Messi' } }] });
  await ingestRoster(env, { teamId: 2, season: 'current', team: { id: 2, name: 'Away FC' }, players: [{ player: { id: 20, name: 'Luis Diaz', firstname: 'Luis', lastname: 'Diaz' } }] });
  const fixtures = [201, 202].map((id, index) => fixtureRow(id, `2026-02-0${index + 1}T00:00:00Z`));
  await ingestSeasonFixtures(env, fixtures, { leagueId: 1, season: 2026 });
  for (const id of [201, 202]) await ingestFixturePlayers(env, id, playersRow(10, 'Lionel Messi', 85, 3), { source: 'test' });
  const result = await evaluateRealPlayerPropQuote(env, { homeTeamId: 1, awayTeamId: 2 }, realQuote());
  assert.equal(result.ok, true, 'the join itself succeeds -- the model, not the join, is what fails closed here');
  assert.equal(result.evaluation.recommendationEligible, false);
  assert.ok(result.evaluation.blockers.includes('PLAYER_SAMPLE_TOO_SMALL'));
});
