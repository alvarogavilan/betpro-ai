const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeForm, knockoutStageContext, deriveFirstLegContext, recentRowsForTeam, HISTORICAL_DEPTH_LIMIT } = require('../../src/intelligence/intelligence-evidence-join');

const TEAM_ID = 501;
const OPPONENT_ID = 999;

function row({ isHome, scored, conceded, id }) {
  return {
    fixture: { id, date: `2026-0${1 + (id % 8)}-01T18:00:00Z`, status: { short: 'FT' } },
    teams: { home: { id: isHome ? TEAM_ID : OPPONENT_ID }, away: { id: isHome ? OPPONENT_ID : TEAM_ID } },
    goals: { home: isHome ? scored : conceded, away: isHome ? conceded : scored }
  };
}

// 15 matches: 10 as home (won all, 2-0), 5 as away (lost all, 0-1) -- real depth beyond the
// old hard 5-match cap, with a genuine home/away split.
const rows = [
  ...Array.from({ length: 10 }, (_, i) => row({ isHome: true, scored: 2, conceded: 0, id: i + 1 })),
  ...Array.from({ length: 5 }, (_, i) => row({ isHome: false, scored: 0, conceded: 1, id: i + 20 }))
];

test('summarizeForm reports real 5/10/20 bands from the same fetched rows, not just the top 5', () => {
  const form = summarizeForm(rows, TEAM_ID);
  assert.equal(form.matches, 5, 'top-level shape stays backward compatible (last-5 based)');
  assert.equal(form.bands.last5.matches, 5);
  assert.equal(form.bands.last10.matches, 10);
  assert.equal(form.bands.last20.matches, 15);
  assert.equal(form.sampleSizeAvailable, 15);
});

test('summarizeForm never pads or estimates a venue split thinner than what was actually played', () => {
  const form = summarizeForm(rows, TEAM_ID);
  assert.equal(form.venueSplit.home.matches, 10);
  assert.equal(form.venueSplit.home.wins, 10);
  assert.equal(form.venueSplit.away.matches, 5);
  assert.equal(form.venueSplit.away.losses, 5);
});

test('summarizeForm with a thin real sample reports the true, smaller sampleSizeAvailable rather than fabricating depth', () => {
  const thin = summarizeForm(rows.slice(0, 5), TEAM_ID);
  assert.equal(thin.sampleSizeAvailable, 5);
  assert.equal(thin.bands.last10.matches, 5);
  assert.equal(thin.bands.last20.matches, 5);
});

test('recentRowsForTeam requests HISTORICAL_DEPTH_LIMIT matches in its primary attempt, at the same single-request cost as before', async () => {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(String(url)); return { ok: true, json: async () => ({ response: rows }) }; };
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key' };
  await recentRowsForTeam(TEAM_ID, { fixture: { date: '2026-07-30T00:00:00Z' }, league: { season: 2026 } }, env, fetchImpl);
  assert.equal(calls.length, 1, 'still exactly one API request for the primary attempt');
  assert.match(calls[0], new RegExp(`last=${HISTORICAL_DEPTH_LIMIT}\\b`));
});

test('knockoutStageContext only reports a leg when the provider\'s own round text says so, never inferred', () => {
  assert.deepEqual(knockoutStageContext({ round: 'Copa Sudamericana - Round of 16 - 2nd Leg' }), { round: 'Copa Sudamericana - Round of 16 - 2nd Leg', isFirstLeg: false, isSecondLeg: true, isTwoLeggedTie: true });
  assert.deepEqual(knockoutStageContext({ round: 'Copa Sudamericana - Round of 16 - 1st Leg' }), { round: 'Copa Sudamericana - Round of 16 - 1st Leg', isFirstLeg: true, isSecondLeg: false, isTwoLeggedTie: true });
  const single = knockoutStageContext({ round: 'Regular Season - 12' });
  assert.equal(single.isFirstLeg, false);
  assert.equal(single.isSecondLeg, false);
  assert.equal(single.isTwoLeggedTie, false);
  assert.deepEqual(knockoutStageContext(null), { round: null, isFirstLeg: false, isSecondLeg: false, isTwoLeggedTie: false });
});

// OBJETIVO 3: first-leg/aggregate context must ONLY ever come from a real completed fixture
// already present in the fetched H2H rows -- never inferred or fabricated.
const HOME_ID = 40, AWAY_ID = 41;
function secondLegFixture() {
  return { fixture: { id: 900, date: '2026-08-05T20:00:00Z' }, league: { name: 'Copa Sudamericana', round: 'Round of 16 - 2nd Leg' } };
}
function h2hRow({ id, date, homeId, homeName, awayId, awayName, homeGoals, awayGoals, leagueName = 'Copa Sudamericana' }) {
  return { fixture: { id, date, status: { short: 'FT' } }, league: { name: leagueName }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: homeGoals, away: awayGoals } };
}

test('deriveFirstLegContext finds a real same-competition first leg and reports the actual scoreline, never a fabricated one', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  const h2hRows = [
    h2hRow({ id: 1, date: '2026-07-28T20:00:00Z', homeId: AWAY_ID, homeName: 'Boca Juniors', awayId: HOME_ID, awayName: "O'Higgins", homeGoals: 1, awayGoals: 1 }),
    h2hRow({ id: 2, date: '2024-03-01T20:00:00Z', homeId: HOME_ID, homeName: "O'Higgins", awayId: AWAY_ID, awayName: 'Boca Juniors', homeGoals: 3, awayGoals: 0, leagueName: 'Friendly' })
  ];
  const context = deriveFirstLegContext(h2hRows, secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID);
  assert.equal(context.verified, true);
  assert.equal(context.firstLegScore, '1-1');
  // The first leg was hosted by the CURRENT fixture's away team (Boca) -- so the current
  // home team's (O'Higgins) goals in that leg are the 1 THEY scored away, not the row's
  // "home" column, which belonged to Boca.
  assert.equal(context.currentHomeGoalsInFirstLeg, 1);
  assert.equal(context.currentAwayGoalsInFirstLeg, 1);
  assert.equal(context.aggregateHomeGoals, 1);
  assert.equal(context.aggregateAwayGoals, 1);
  // The 2024 friendly is a different competition and must never be picked as "the" first leg.
  assert.notEqual(context.firstLegDate, '2024-03-01T20:00:00Z');
});

test('deriveFirstLegContext explicitly reports non-verification instead of inventing a first leg', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  assert.deepEqual(deriveFirstLegContext([], secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID), { verified: false, reason: 'FIRST_LEG_NOT_FOUND_IN_AVAILABLE_H2H' });
  // A first-leg fixture itself has no earlier leg to look up.
  const firstLegStage = knockoutStageContext({ name: 'Copa Sudamericana', round: 'Round of 16 - 1st Leg' });
  assert.deepEqual(deriveFirstLegContext([], secondLegFixture(), firstLegStage, HOME_ID, AWAY_ID), { verified: false, reason: 'CURRENT_FIXTURE_IS_FIRST_LEG' });
  // A single-leg competition round never even attempts a first-leg lookup.
  assert.equal(deriveFirstLegContext([], secondLegFixture(), knockoutStageContext({ round: 'Regular Season - 12' }), HOME_ID, AWAY_ID), null);
});

test('deriveFirstLegContext never matches a same-competition meeting outside the plausible tie window', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  const tooOld = [h2hRow({ id: 3, date: '2025-01-01T20:00:00Z', homeId: HOME_ID, homeName: "O'Higgins", awayId: AWAY_ID, awayName: 'Boca Juniors', homeGoals: 2, awayGoals: 2 })];
  assert.deepEqual(deriveFirstLegContext(tooOld, secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID), { verified: false, reason: 'FIRST_LEG_NOT_FOUND_IN_AVAILABLE_H2H' });
});
