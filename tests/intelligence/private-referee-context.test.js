import test from 'node:test';
import assert from 'node:assert/strict';
import { getPrivateRefereeContext, refereeCardTally, refereeCardTallyBySide } from '../../src/intelligence/private-referee-context.js';
import { indexFixtureRows } from '../../src/intelligence/private-football-directory.js';
import { ingestFixtureEvents } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

// refereeCardTallyBySide is an additive sibling of the existing refereeCardTally -- it must never
// change refereeCardTally's own return shape or behavior.
test('refereeCardTally keeps its exact existing shape and behavior (untouched by the new split function)', () => {
  const events = [
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } },
    { type: 'Card', detail: 'Red Card', team: { id: 2 } },
    { type: 'Goal', detail: 'Penalty', team: { id: 1 } }
  ];
  assert.deepEqual(refereeCardTally(events), { yellowCards: 1, redCards: 1, penaltiesAwarded: 1 });
});

test('refereeCardTallyBySide splits real card/penalty events by the real home/away team.id', () => {
  const events = [
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } },
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } },
    { type: 'Card', detail: 'Red Card', team: { id: 2 } },
    { type: 'Goal', detail: 'Penalty', team: { id: 2 } },
    { type: 'Card', detail: 'Second Yellow card', team: { id: 1 } }
  ];
  const split = refereeCardTallyBySide(events, 1, 2);
  assert.deepEqual(split.home, { yellowCards: 3, redCards: 1, penaltiesAwarded: 0 });
  assert.deepEqual(split.away, { yellowCards: 0, redCards: 1, penaltiesAwarded: 1 });
  assert.equal(split.unmatchedEvents, 0);
});

test('refereeCardTallyBySide reports unmatchedEvents rather than guessing a side, and accepts canonical or raw team ids', () => {
  const events = [
    { type: 'Card', detail: 'Yellow Card', team: { id: 999 } },
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } }
  ];
  const split = refereeCardTallyBySide(events, 'api-football:team:1', 'api-football:team:2');
  assert.deepEqual(split.home, { yellowCards: 1, redCards: 0, penaltiesAwarded: 0 });
  assert.deepEqual(split.away, { yellowCards: 0, redCards: 0, penaltiesAwarded: 0 });
  assert.equal(split.unmatchedEvents, 1);
});

function fixtureRow(id, referee = 'Michael Oliver', homeId = 1, awayId = 2) {
  return {
    fixture: { id, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, referee },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: homeId, name: 'Alpha' }, away: { id: awayId, name: 'Beta' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  };
}

test('getPrivateRefereeContext exposes a real, additive homeAwaySplit alongside the existing totals/perMatch', async () => {
  const env = { LIVE_KV: kv() };
  await indexFixtureRows(env, [fixtureRow(801), fixtureRow(802), fixtureRow(803)]);
  // Home team is id 1, away team is id 2 in every seeded fixture above.
  await ingestFixtureEvents(env, 801, [{ type: 'Card', detail: 'Yellow Card', team: { id: 1 } }], { source: 'test' });
  await ingestFixtureEvents(env, 802, [{ type: 'Card', detail: 'Red Card', team: { id: 2 } }], { source: 'test' });
  await ingestFixtureEvents(env, 803, [{ type: 'Goal', detail: 'Penalty', team: { id: 1 } }, { type: 'Card', detail: 'Yellow Card', team: { id: 2 } }], { source: 'test' });

  const context = await getPrivateRefereeContext(env, 'Michael Oliver');
  assert.equal(context.available, true);
  // Existing fields stay exactly as before this feature existed.
  assert.deepEqual(context.totals, { yellowCards: 2, redCards: 1, penaltiesAwarded: 1 });

  assert.equal(context.homeAwaySplit.available, true);
  assert.equal(context.homeAwaySplit.matchesWithResolvedHomeAway, 3);
  assert.deepEqual(context.homeAwaySplit.totals.home, { yellowCards: 1, redCards: 0, penaltiesAwarded: 1 });
  assert.deepEqual(context.homeAwaySplit.totals.away, { yellowCards: 1, redCards: 1, penaltiesAwarded: 0 });
  assert.deepEqual(context.homeAwaySplit.homeCardsPerMatch, { yellowCards: 0.33, redCards: 0, penaltiesAwarded: 0.33 });
  assert.deepEqual(context.homeAwaySplit.awayCardsPerMatch, { yellowCards: 0.33, redCards: 0.33, penaltiesAwarded: 0 });
});

test('getPrivateRefereeContext reports honest homeAwaySplit unavailability when fixture identity is not resolvable, without breaking existing totals', async () => {
  const env = { LIVE_KV: kv() };
  // Seed the referee-fixture index directly (bypassing indexFixtureRows' own fixture-entity
  // upsert), so the fixture events exist and are discoverable, but no directory 'fixture' entity
  // (and therefore no real homeTeamId/awayTeamId) exists for these fixtures -- the split must
  // degrade honestly to unavailable, while totals/perMatch stay populated exactly as before this
  // feature existed.
  const directory = await import('../../src/intelligence/private-football-directory.js');
  await env.LIVE_KV.put(directory.refereeFixturesKey('Bench Referee'), JSON.stringify(['910', '911', '912']));
  await ingestFixtureEvents(env, 910, [{ type: 'Card', detail: 'Yellow Card', team: { id: 1 } }], { source: 'test' });
  await ingestFixtureEvents(env, 911, [{ type: 'Card', detail: 'Red Card', team: { id: 2 } }], { source: 'test' });
  await ingestFixtureEvents(env, 912, [{ type: 'Goal', detail: 'Penalty', team: { id: 1 } }], { source: 'test' });

  const context = await getPrivateRefereeContext(env, 'Bench Referee');
  assert.equal(context.available, true);
  assert.deepEqual(context.totals, { yellowCards: 1, redCards: 1, penaltiesAwarded: 1 });
  assert.equal(context.homeAwaySplit.available, false);
  assert.equal(context.homeAwaySplit.matchesWithResolvedHomeAway, 0);
  assert.equal(context.homeAwaySplit.reason, 'NOT_ENOUGH_DATA_WITH_RESOLVED_HOME_AWAY_IDENTITY');
  assert.equal(context.homeAwaySplit.homeCardsPerMatch, null);
  assert.equal(context.homeAwaySplit.awayCardsPerMatch, null);
});

test('getPrivateRefereeContext still degrades exactly as before for an unknown/under-sampled referee', async () => {
  const env = { LIVE_KV: kv() };
  const neverSeen = await getPrivateRefereeContext(env, 'Unknown Referee');
  assert.equal(neverSeen.available, false);
  assert.equal(neverSeen.reason, 'REFEREE_NOT_YET_INDEXED');

  await indexFixtureRows(env, [fixtureRow(950, 'Under Sampled')]);
  await ingestFixtureEvents(env, 950, [{ type: 'Card', detail: 'Yellow Card', team: { id: 1 } }], { source: 'test' });
  const underSampled = await getPrivateRefereeContext(env, 'Under Sampled');
  assert.equal(underSampled.available, false);
  assert.equal(underSampled.reason, 'NOT_ENOUGH_DATA');
  assert.equal(underSampled.homeAwaySplit, undefined);
});
