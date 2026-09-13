import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlayerIdentity, normalizePlayerName, initialSurnameMatch } from '../../src/intelligence/player-identity-resolver.js';
import { ingestRoster } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

async function seedFixtureRosters(env, overrides = {}) {
  await ingestRoster(env, { teamId: 1, season: 'current', team: { id: 1, name: 'Home FC' }, players: [
    { player: { id: 101, name: 'Lionel Messi', firstname: 'Lionel', lastname: 'Messi' } },
    { player: { id: 102, name: 'Marco Silva', firstname: 'Marco', lastname: 'Silva' } },
    ...(overrides.homeExtra || [])
  ] });
  await ingestRoster(env, { teamId: 2, season: 'current', team: { id: 2, name: 'Away FC' }, players: [
    { player: { id: 201, name: 'Luis Diaz', firstname: 'Luis', lastname: 'Diaz' } },
    { player: { id: 202, name: 'Marco Reus', firstname: 'Marco', lastname: 'Reus' } },
    ...(overrides.awayExtra || [])
  ] });
}

test('normalizePlayerName strips diacritics and normalizes case/spacing', () => {
  assert.equal(normalizePlayerName('Luis Díaz'), 'luis diaz');
  assert.equal(normalizePlayerName('  L.   Messi '), 'l messi');
});

test('initialSurnameMatch accepts a real Bet365-style abbreviation but never two full names that merely share an initial', () => {
  assert.equal(initialSurnameMatch('L. Messi', 'Lionel Messi'), true);
  assert.equal(initialSurnameMatch('Lionel Messi', 'Luis Diaz'), false);
  assert.equal(initialSurnameMatch('L. Messi', 'Luis Diaz'), false);
});

test('resolves an exact real full-name label to the correct real roster player', async () => {
  const env = { LIVE_KV: kv() };
  await seedFixtureRosters(env);
  const result = await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, 'Lionel Messi');
  assert.equal(result.ok, true);
  assert.equal(result.playerId, 'api-football:player:101');
  assert.equal(result.side, 'home');
  assert.equal(result.matchStrategy, 'EXACT_NORMALIZED_NAME');
});

test('resolves a real Bet365-style abbreviated label ("L. Messi") uniquely', async () => {
  const env = { LIVE_KV: kv() };
  await seedFixtureRosters(env);
  const result = await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, 'L. Messi');
  assert.equal(result.ok, true);
  assert.equal(result.playerId, 'api-football:player:101');
  assert.equal(result.matchStrategy, 'SURNAME_AND_FIRST_INITIAL');
});

test('rejects an abbreviated label outright when it is genuinely ambiguous across the two real rosters -- never guesses', async () => {
  const env = { LIVE_KV: kv() };
  // Both rosters have a "Marco <Surname starting differently>" -- "M. Silva" and "M. Reus" are
  // each individually unique, but a same-initial, different-surname collision must never match.
  await seedFixtureRosters(env, { homeExtra: [{ player: { id: 103, name: 'Marco Reus', firstname: 'Marco', lastname: 'Reus' } }] });
  const result = await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, 'M. Reus');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'AMBIGUOUS_SURNAME_MATCH');
});

test('rejects a label with no real match, never inventing a closest guess', async () => {
  const env = { LIVE_KV: kv() };
  await seedFixtureRosters(env);
  const result = await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, 'Someone Unrelated');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'NO_MATCH');
});

test('rejects with a distinct, honest reason when neither roster has been ingested yet -- not treated as a bug', async () => {
  const env = { LIVE_KV: kv() };
  const result = await resolvePlayerIdentity(env, { homeTeamId: 999, awayTeamId: 998 }, 'Lionel Messi');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'ROSTER_NOT_YET_INGESTED');
});

test('requires both a real label and both real team ids -- never resolves against a partial identity', async () => {
  const env = { LIVE_KV: kv() };
  await seedFixtureRosters(env);
  assert.equal((await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, '')).reason, 'PLAYER_LABEL_REQUIRED');
  assert.equal((await resolvePlayerIdentity(env, { homeTeamId: 1 }, 'Lionel Messi')).reason, 'TEAM_IDS_REQUIRED');
});

test('never resolves a player from outside the two real fixture rosters', async () => {
  const env = { LIVE_KV: kv() };
  await seedFixtureRosters(env);
  await ingestRoster(env, { teamId: 3, season: 'current', team: { id: 3, name: 'Third FC' }, players: [{ player: { id: 301, name: 'Someone Else', firstname: 'Someone', lastname: 'Else' } }] });
  const result = await resolvePlayerIdentity(env, { homeTeamId: 1, awayTeamId: 2 }, 'Someone Else');
  assert.equal(result.ok, false, 'a real player on a third, uninvolved team must never resolve for this fixture');
});
