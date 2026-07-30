const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeForm, knockoutStageContext, recentRowsForTeam, HISTORICAL_DEPTH_LIMIT } = require('../../src/intelligence/intelligence-evidence-join');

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
