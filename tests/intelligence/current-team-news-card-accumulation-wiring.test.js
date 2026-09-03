import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPickWithApiFootballCurrentTeamNews } from '../../src/intelligence/api-football-current-team-news.js';
import { ingestSeasonFixtures, ingestRoster, ingestFixturePlayers } from '../../src/intelligence/private-football-warehouse.js';

// Companion to test/player-streaks-current-team-news-wiring.test.js: proves the real
// informational accumulated-card count (private-player-card-accumulation-context.js) reaches a
// real PREMATCH pick's official-lineup evidence alongside (never replacing) real player-streak
// evidence, through the real, unmodified attachPlayerStreaks()/enrichPickWithApiFootballCurrentTeamNews.

const NOW = '2026-07-27T12:00:00.000Z';
const FIXTURE_ID = '990002';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
function lineup(teamId, name, coachName) {
  return {
    team: { id: teamId, name }, formation: '4-3-3', coach: { id: teamId + 100, name: coachName },
    startXI: Array.from({ length: 11 }, (_, index) => ({ player: { id: teamId * 100 + index, name: `${name} Starter ${index + 1}`, number: index + 1, pos: 'M' } })),
    substitutes: []
  };
}
function bestPick() {
  return {
    id: 'pick-2', eventId: FIXTURE_ID, generatedAt: NOW, competition: 'La Liga',
    fixture: { home: 'Real Sociedad', away: 'Villarreal', kickoff: '2026-07-27T20:00:00.000Z', status: 'PRE_MATCH' },
    market: { name: 'match_winner', selection: 'home' },
    intelligence: { modelProbability: 0.48, edge: 0.0718 },
    dossier: { eventId: FIXTURE_ID },
    source: { opportunity: { eventId: FIXTURE_ID } }
  };
}
function response(payload) { return { ok: true, status: 200, json: async () => payload }; }
async function directRequestRows({ url, headers, fetchImpl }) {
  const providerResponse = await fetchImpl(url, { headers });
  const payload = await providerResponse.json();
  if (!providerResponse.ok || (payload?.errors && (Array.isArray(payload.errors) ? payload.errors.length : Object.keys(payload.errors).length))) throw new Error('api_football_error');
  return Array.isArray(payload?.response) ? payload.response : [];
}
async function successfulFetch(url) {
  const parsed = new URL(String(url));
  if (parsed.pathname === '/fixtures/lineups') return response({ errors: [], response: [lineup(1, 'Real Sociedad', 'Imanol'), lineup(2, 'Villarreal', 'Marcelino')] });
  if (parsed.pathname === '/injuries') return response({ errors: [], response: [] });
  throw new Error(`unexpected ${url}`);
}

test('real official lineup identity also carries a real, clearly-labeled informational accumulated-card count -- never a suspension claim', async () => {
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key', LIVE_KV: kv() };
  await ingestRoster(env, { teamId: 1, season: '2026', team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Real Sociedad Starter 1' } }] });
  await ingestSeasonFixtures(env, [
    { fixture: { id: 500, date: '2026-07-13T20:00:00Z', status: { short: 'FT' } }, league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 }, teams: { home: { id: 1, name: 'Real Sociedad' }, away: { id: 3, name: 'Getafe' } }, goals: { home: 2, away: 0 }, score: { fulltime: { home: 2, away: 0 } } },
    { fixture: { id: 501, date: '2026-07-20T20:00:00Z', status: { short: 'FT' } }, league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 }, teams: { home: { id: 1, name: 'Real Sociedad' }, away: { id: 4, name: 'Alaves' } }, goals: { home: 1, away: 1 }, score: { fulltime: { home: 1, away: 1 } } }
  ], { leagueId: 1, season: 2026 });
  await ingestFixturePlayers(env, 500, [{ team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Real Sociedad Starter 1' }, statistics: [{ games: { minutes: 90, rating: '7.6' }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });
  await ingestFixturePlayers(env, 501, [{ team: { id: 1, name: 'Real Sociedad' }, players: [{ player: { id: 100, name: 'Real Sociedad Starter 1' }, statistics: [{ games: { minutes: 90, rating: '7.1' }, cards: { yellow: 1, red: 0 } }] }] }], { source: 'test' });

  const enriched = await enrichPickWithApiFootballCurrentTeamNews(env, bestPick(), { fetchImpl: successfulFetch, now: NOW, requestRows: directRequestRows });
  assert.equal(enriched.ok, true);
  const realSociedad = enriched.evidence.playerStreaks.teams.find(row => row.team.name === 'Real Sociedad');
  const starter1 = realSociedad.starters.find(player => player.playerId === 100);

  assert.equal(starter1.streak.available, true, 'streak evidence must still be attached unchanged');
  assert.equal(starter1.cardAccumulation.available, true);
  assert.equal(starter1.cardAccumulation.realYellowCardsThisScope, 2);
  assert.equal(starter1.cardAccumulation.realRedCardsThisScope, 0);
  assert.equal(starter1.cardAccumulation.informationalOnly, true);
  assert.match(starter1.cardAccumulation.note, /NOT a suspension prediction/);

  const starter2 = realSociedad.starters.find(player => player.playerId === 101);
  assert.equal(starter2.cardAccumulation.available, false);
  assert.equal(starter2.cardAccumulation.reason, 'PLAYER_NOT_YET_INDEXED');
});
