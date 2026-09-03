import test from 'node:test';
import assert from 'node:assert/strict';
import { getLiveFixtureTeamContext } from '../../src/intelligence/live-fixture-team-context.js';
import { ingestSeasonFixtures, ingestFixturePlayers, ingestRoster, readFixtureDetail } from '../../src/intelligence/private-football-warehouse.js';

// Companion to test/player-streaks-current-team-news-wiring.test.js, for LIVE: proves the same
// real official-lineup/injuries fetch and zero-extra-API-cost player-streak attachment PREMATCH
// already has (api-football-current-team-news.js) also works for an in-play LIVE fixture, which
// previously had NO real per-player/lineup identity anywhere in its pipeline.

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
function lineupRow(teamId, name, coachName) {
  return {
    team: { id: teamId, name }, formation: '4-3-3', coach: { id: teamId + 100, name: coachName },
    startXI: Array.from({ length: 11 }, (_, index) => ({ player: { id: teamId * 100 + index, name: `${name} Starter ${index + 1}`, number: index + 1, pos: 'M' } })),
    substitutes: []
  };
}
function response(payload) { return { ok: true, status: 200, json: async () => payload }; }
async function directRequestRows({ url, headers, fetchImpl }) {
  const providerResponse = await fetchImpl(url, { headers });
  const payload = await providerResponse.json();
  if (!providerResponse.ok || (payload?.errors && (Array.isArray(payload.errors) ? payload.errors.length : Object.keys(payload.errors).length))) throw new Error('api_football_error');
  return Array.isArray(payload?.response) ? payload.response : [];
}

test('real official lineups + injuries are fetched, archived, and player streaks attached for a real LIVE fixture', async () => {
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key', LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: 'current', team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Real Sociedad Starter 1' } }] });
  await ingestSeasonFixtures(env, [{
    fixture: { id: 500, date: '2026-07-20T20:00:00Z', status: { short: 'FT' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 1, name: 'Real Sociedad' }, away: { id: 3, name: 'Getafe' } },
    goals: { home: 2, away: 0 }, score: { fulltime: { home: 2, away: 0 } }
  }], { leagueId: 1, season: 2026 });
  await ingestFixturePlayers(env, 500, [{ team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Real Sociedad Starter 1' }, statistics: [{ games: { minutes: 90, rating: '7.6' }, shots: { total: 3, on: 2 }, goals: { total: 1, assists: 0 }, cards: { yellow: 0, red: 0 } }] }] }], { source: 'test' });

  const fetchImpl = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === '/fixtures/lineups') return response({ errors: [], response: [lineupRow(1, 'Real Sociedad', 'Imanol'), lineupRow(2, 'Villarreal', 'Marcelino')] });
    if (parsed.pathname === '/injuries') return response({ errors: [], response: [{ player: { id: 205, name: 'Injured Player', type: 'Missing Fixture', reason: 'Hamstring Injury' }, team: { id: 2, name: 'Villarreal' } }] });
    throw new Error(`unexpected ${url}`);
  };

  const context = await getLiveFixtureTeamContext(env, 700123, { fetchImpl, requestRows: directRequestRows });

  assert.equal(context.available, true);
  assert.equal(context.lineups.status, 'VERIFIED');
  assert.equal(context.lineups.teams.length, 2);
  const realSociedad = context.lineups.teams.find(row => row.team.name === 'Real Sociedad');
  const starter1 = realSociedad.starters.find(player => player.id === 100);
  assert.ok(starter1, 'expected starter 100 in the parsed real lineup');
  const streakEntry = context.lineups.playerStreaks.find(row => row.team.name === 'Real Sociedad').starters.find(player => player.playerId === 100);
  assert.equal(streakEntry.streak.available, true);
  assert.equal(streakEntry.streak.matchesFound, 1);

  assert.equal(context.injuries.status, 'VERIFIED');
  assert.equal(context.injuries.count, 1);
  assert.equal(context.injuries.players[0].playerName, 'Injured Player');
  assert.equal(context.suspensions.count, 0);

  // Real archival into the shared fixture-detail record: future streak/history lookups on these
  // exact players/fixture can now read this real ingested data back.
  const archived = await readFixtureDetail(env, 700123);
  assert.equal(archived.lineups.length, 2);
  assert.equal(archived.injuries.length, 1);
});

test('honest degradation: no API key configured', async () => {
  const context = await getLiveFixtureTeamContext({}, 700123, {});
  assert.equal(context.available, false);
  assert.equal(context.reason, 'LIVE_TEAM_CONTEXT_API_FOOTBALL_KEY_REQUIRED');
});

test('honest degradation: fixture id required', async () => {
  const context = await getLiveFixtureTeamContext({ BETPRO_API_FOOTBALL_KEY: 'k' }, null, {});
  assert.equal(context.available, false);
  assert.equal(context.reason, 'LIVE_TEAM_CONTEXT_FIXTURE_ID_REQUIRED');
});

test('honest degradation: lineups not yet published (incomplete) and injuries source failure both reported, never fabricated', async () => {
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key', LIVE_KV: kv() };
  const fetchImpl = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === '/fixtures/lineups') return response({ errors: [], response: [lineupRow(1, 'Real Sociedad', 'Imanol')] });
    if (parsed.pathname === '/injuries') return { ok: false, status: 500, json: async () => ({ errors: ['boom'] }) };
    throw new Error(`unexpected ${url}`);
  };
  const context = await getLiveFixtureTeamContext(env, 700124, { fetchImpl, requestRows: directRequestRows });
  // Only one team's lineup published -- real data, but not the complete picture required before
  // this is treated as verified.
  assert.equal(context.lineups.status, 'UNAVAILABLE');
  assert.equal(context.lineups.reason, 'official_lineups_not_found_for_live_fixture');
  assert.deepEqual(context.lineups.teams, []);
  assert.equal(context.lineups.playerStreaks, null);
  assert.equal(context.injuries.status, 'SOURCE_FAILED');
  assert.equal(context.available, false);
});
