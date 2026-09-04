const test = require('node:test');
const assert = require('node:assert/strict');

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

// Real record shape written by live-first-half-outcome-labeling.js's OUTCOME_TEAM_PREFIX
// accumulator (see that module's compactObservation()).
function record(overrides = {}) {
  return {
    fixtureId: String(1000 + Math.floor(Math.random() * 100000)), teamId: 'api-football:team:10', opponentTeamId: 'api-football:team:20',
    side: 'home', leagueId: '1', season: '2026', minute: 20, minuteBracket: '11-20',
    scoreOwn: 0, scoreOpponent: 0, shotsOnTarget: 3, totalShots: 6, xg: null, corners: 2, dangerousAttacks: 20, redCards: null,
    ownScoredAfter: false, opponentScoredAfter: false, anotherGoalAfter: false, observedAt: new Date().toISOString(),
    ...overrides
  };
}

// Mirrors live-first-half-outcome-labeling.js's own OUTCOME_TEAM_PREFIX key shape exactly (its KV
// key suffix is the RAW team id, stripped of any "api-football:team:" prefix) -- seeding straight
// through loadTeamFirstHalfOutcomeHistory's own module keeps this test honest about the real key a
// production write would use, rather than guessing a parallel one.
async function seedTeam(env, teamId, records) {
  const raw = String(teamId).includes(':') ? String(teamId).split(':').pop() : String(teamId);
  await env.LIVE_KV.put(`betpro:live-first-half-outcome-labels:v1:team:${raw}`, JSON.stringify({ model: 'live-first-half-outcome-labels-team-v1', teamId, records }));
}

test('wilsonInterval stays within [0,1], is real (not fabricated) and widens as the sample shrinks', async () => {
  const { wilsonInterval } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const large = wilsonInterval(50, 100);
  const small = wilsonInterval(5, 10);
  assert.ok(large.lower >= 0 && large.upper <= 1);
  assert.ok(small.lower >= 0 && small.upper <= 1);
  assert.ok((small.upper - small.lower) > (large.upper - large.lower), 'a smaller real sample must produce a wider real interval');
  assert.equal(wilsonInterval(0, 0).lower, null);
});

test('conditionalRate refuses to compute a rate below the minimum sample and reports the real count instead', async () => {
  const { conditionalRate, MIN_CONDITIONAL_SAMPLE } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const tooFew = Array.from({ length: MIN_CONDITIONAL_SAMPLE - 1 }, () => record({ ownScoredAfter: true }));
  const result = conditionalRate(tooFew, row => row.ownScoredAfter);
  assert.equal(result.available, false);
  assert.equal(result.reason, 'SAMPLE_BELOW_MINIMUM');
  assert.equal(result.sampleSize, MIN_CONDITIONAL_SAMPLE - 1);

  const enough = Array.from({ length: MIN_CONDITIONAL_SAMPLE }, (_, i) => record({ ownScoredAfter: i < 9 }));
  const ok = conditionalRate(enough, row => row.ownScoredAfter);
  assert.equal(ok.available, true);
  assert.equal(ok.fraction, `9/${MIN_CONDITIONAL_SAMPLE}`);
  assert.ok(ok.confidenceInterval.lower >= 0 && ok.confidenceInterval.upper <= 1);
});

test('getFirstHalfConditionalStats degrades honestly when a team has no labeled first-half observations yet', async () => {
  const { getFirstHalfConditionalStats } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const env = { LIVE_KV: kv() };
  const result = await getFirstHalfConditionalStats(env, { teamId: 'api-football:team:999' });
  assert.equal(result.available, false);
  assert.equal(result.reason, 'NO_LABELED_FIRST_HALF_OBSERVATIONS_YET');
});

test('getFirstHalfConditionalStats reports real per-dimension breakdowns with honest per-bucket sample gating', async () => {
  const { getFirstHalfConditionalStats, MIN_CONDITIONAL_SAMPLE } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const env = { LIVE_KV: kv() };
  const records = [];
  // 30 real observations at minute bracket 11-20 with real xg present, 18 of which the team scores again.
  for (let i = 0; i < 30; i += 1) records.push(record({ minute: 15, minuteBracket: '11-20', xg: 0.6, ownScoredAfter: i < 18, observedAt: new Date(2026, 7, i + 1).toISOString() }));
  // 5 real observations at minute bracket 31-40 -- below MIN_CONDITIONAL_SAMPLE, must report unavailable.
  for (let i = 0; i < 5; i += 1) records.push(record({ minute: 35, minuteBracket: '31-40', xg: null, ownScoredAfter: true, observedAt: new Date(2026, 7, 31 + i).toISOString() }));
  await seedTeam(env, 'api-football:team:10', records);

  const result = await getFirstHalfConditionalStats(env, { teamId: 'api-football:team:10' });
  assert.equal(result.available, true);
  assert.equal(result.sampleSize, 35);
  assert.equal(result.minimumSample, MIN_CONDITIONAL_SAMPLE);
  assert.equal(result.uncertaintyMethod, 'WILSON_SCORE_95PCT');

  assert.equal(result.overall.ownScores.available, true);
  assert.equal(result.overall.ownScores.fraction, '23/35');
  assert.ok(result.overall.ownScores.confidenceInterval.lower < result.overall.ownScores.rate / 100);

  assert.equal(result.byMinuteBracket.ownScores['11-20'].available, true);
  assert.equal(result.byMinuteBracket.ownScores['11-20'].fraction, '18/30');
  assert.equal(result.byMinuteBracket.ownScores['31-40'].available, false, 'a real bucket below the minimum sample must never expose a rate');
  assert.equal(result.byMinuteBracket.ownScores['31-40'].sampleSize, 5);

  // Real xG is present for exactly 30 of the 35 records -- the other 5 must never get a fabricated xg bucket.
  assert.equal(result.byXg.recordsWithRealXg, 30);
  assert.equal(result.byXg.totalRecords, 35);

  // Red cards were never captured for any of these seeded records -- honestly reported as absent, not zeroed.
  assert.equal(result.byRedCards.recordsWithRealRedCardData, 0);
  assert.equal(result.byRedCards.note, 'NO_REAL_RED_CARD_DATA_CAPTURED_FOR_THIS_TEAM_YET');

  assert.equal(result.squadStrength.available, false);
  assert.equal(result.squadStrength.note, 'NO_REAL_LINEUP_OR_INJURY_DATA_INGESTED_FOR_THESE_FIXTURES_YET');
});

test('getFirstHalfConditionalStats joins real confirmed-absence data when live-fixture-team-context.js has ingested it', async () => {
  const { ingestFixtureInjuries } = await import('../../src/intelligence/private-football-warehouse.js');
  const { getFirstHalfConditionalStats, MIN_CONDITIONAL_SAMPLE } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const env = { LIVE_KV: kv() };
  const records = [];
  // 25 records tied to a fixture with 3 real confirmed absences for this team (teamId 10) --
  // 25 more tied to a fixture with zero real confirmed absences for this team.
  for (let i = 0; i < MIN_CONDITIONAL_SAMPLE; i += 1) records.push(record({ fixtureId: 'fx-thin-squad', teamId: '10', ownScoredAfter: i < 5, observedAt: new Date(2026, 8, i + 1).toISOString() }));
  for (let i = 0; i < MIN_CONDITIONAL_SAMPLE; i += 1) records.push(record({ fixtureId: 'fx-full-squad', teamId: '10', ownScoredAfter: i < 20, observedAt: new Date(2026, 9, i + 1).toISOString() }));
  await seedTeam(env, '10', records);
  // Stored in the exact real injurySummary() output shape live-fixture-team-context.js already
  // persists (flat teamId, not a nested team.id) -- see api-football-current-team-news.js.
  await ingestFixtureInjuries(env, 'fx-thin-squad', [
    { playerId: 1, playerName: 'A', teamId: 10, teamName: 'Home', type: 'Injury', reason: 'Knee', fixtureId: 'fx-thin-squad' },
    { playerId: 2, playerName: 'B', teamId: 10, teamName: 'Home', type: 'Injury', reason: 'Ankle', fixtureId: 'fx-thin-squad' },
    { playerId: 3, playerName: 'C', teamId: 10, teamName: 'Home', type: 'Injury', reason: 'Hamstring', fixtureId: 'fx-thin-squad' },
    { playerId: 4, playerName: 'D', teamId: 20, teamName: 'Away', type: 'Injury', reason: 'Illness', fixtureId: 'fx-thin-squad' }
  ]);
  await ingestFixtureInjuries(env, 'fx-full-squad', []);

  const result = await getFirstHalfConditionalStats(env, { teamId: '10' });
  assert.equal(result.squadStrength.available, true);
  assert.equal(result.squadStrength.recordsWithRealAbsenceData, 50);
  assert.equal(result.squadStrength.buckets.ownScores['3+'].fraction, '5/25');
  assert.equal(result.squadStrength.buckets.ownScores['0'].fraction, '20/25');
});

test('getFirstHalfConditionalStats recentVsFull never implies a 49-match rate from fewer than 49 real matches', async () => {
  const { getFirstHalfConditionalStats } = await import('../../src/intelligence/first-half-conditional-outcome-stats.js');
  const env = { LIVE_KV: kv() };
  const records = Array.from({ length: 30 }, (_, i) => record({ ownScoredAfter: i < 15, observedAt: new Date(2026, 7, i + 1).toISOString() }));
  await seedTeam(env, 'api-football:team:11', records);

  const result = await getFirstHalfConditionalStats(env, { teamId: 'api-football:team:11' });
  assert.equal(result.recentVsFull.recent.available, 30);
  assert.equal(result.recentVsFull.recent.requested, 49);
  assert.ok(result.recentVsFull.recent.note.includes('30 of 49'));
  assert.equal(result.recentVsFull.recent.rates.ownScores.available, true);
  assert.equal(result.recentVsFull.recent.rates.ownScores.fraction, '15/30');
  assert.equal(result.recentVsFull.full.available, 30);
});
