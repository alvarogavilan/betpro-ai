import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlayerCardAccumulationContext } from '../../src/intelligence/private-player-card-accumulation-context.js';
import { ingestRoster, ingestSeasonFixtures, ingestFixturePlayers } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

function fixtureRow(id, date, homeId, awayId) {
  return {
    fixture: { id, date, status: { short: 'FT' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: homeId, name: 'Real Sociedad' }, away: { id: awayId, name: 'Rival' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  };
}

test('real accumulated yellow/red cards are counted from real ingested per-match player statistics, scoped to the player\'s indexed season', async () => {
  const env = { LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: '2026', team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Starter 1' } }] });
  await ingestSeasonFixtures(env, [fixtureRow(501, '2026-01-01T20:00:00Z', 1, 9), fixtureRow(502, '2026-01-08T20:00:00Z', 1, 9), fixtureRow(503, '2026-01-15T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  await ingestFixturePlayers(env, 501, [{ team: { id: 1 }, players: [{ player: { id: 100 }, statistics: [{ games: { minutes: 90 }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });
  await ingestFixturePlayers(env, 502, [{ team: { id: 1 }, players: [{ player: { id: 100 }, statistics: [{ games: { minutes: 90 }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });
  await ingestFixturePlayers(env, 503, [{ team: { id: 1 }, players: [{ player: { id: 100 }, statistics: [{ games: { minutes: 90 }, cards: { yellow: 0, red: 1 } }] }] }], { source: 'test' });

  const context = await getPlayerCardAccumulationContext(env, 100);
  assert.equal(context.available, true);
  assert.equal(context.realYellowCardsThisScope, 2);
  assert.equal(context.realRedCardsThisScope, 1);
  assert.equal(context.matchesWithRealCardData, 3);
  assert.equal(context.informationalOnly, true);
  assert.match(context.note, /NOT a suspension prediction/);
  assert.equal(context.scope, 'season');
  assert.equal(context.season, '2026');
});

test('honest degradation: player id required', async () => {
  const context = await getPlayerCardAccumulationContext({}, null);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'PLAYER_ID_REQUIRED');
});

test('honest degradation: player not yet indexed', async () => {
  const context = await getPlayerCardAccumulationContext({ LIVE_KV: kv() }, 999);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'PLAYER_NOT_YET_INDEXED');
});

test('honest degradation: indexed player with no real ingested per-match card data yet', async () => {
  const env = { LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: '2026', team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Starter 1' } }] });
  await ingestSeasonFixtures(env, [fixtureRow(501, '2026-01-01T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  // No ingestFixturePlayers call -- no real per-match data exists for this player yet.
  const context = await getPlayerCardAccumulationContext(env, 100);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'NOT_ENOUGH_DATA');
  assert.equal(context.matchesWithRealCardData, 0);
});

test('explicit competitionId scoping restricts the count to that real competition only', async () => {
  const env = { LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: '2026', team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Starter 1' } }] });
  await ingestSeasonFixtures(env, [{
    fixture: { id: 601, date: '2026-01-01T20:00:00Z', status: { short: 'FT' } },
    league: { id: 2, name: 'Copa del Rey', country: 'Spain', season: 2026 },
    teams: { home: { id: 1, name: 'Real Sociedad' }, away: { id: 9, name: 'Rival' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  }], { leagueId: 2, season: 2026 });
  await ingestFixturePlayers(env, 601, [{ team: { id: 1 }, players: [{ player: { id: 100 }, statistics: [{ games: { minutes: 90 }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });
  await ingestSeasonFixtures(env, [fixtureRow(602, '2026-01-08T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  await ingestFixturePlayers(env, 602, [{ team: { id: 1 }, players: [{ player: { id: 100 }, statistics: [{ games: { minutes: 90 }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });

  const cupOnly = await getPlayerCardAccumulationContext(env, 100, { competitionId: 2 });
  assert.equal(cupOnly.available, true);
  assert.equal(cupOnly.realYellowCardsThisScope, 1);
  // The player's own indexed roster season ("2026") is also applied automatically alongside the
  // explicit competitionId -- both real fixtures happen to share that season, so this scoping
  // still correctly isolates the single cup fixture.
  assert.equal(cupOnly.scope, 'competitionId_and_season');
});
