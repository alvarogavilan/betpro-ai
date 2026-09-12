import test from 'node:test';
import assert from 'node:assert/strict';
import { upsertLibraryEntity } from '../../src/intelligence/football-library.js';
import {
  finishedGoals, teamRollingPriors, blindPrediction, actualOutcome,
  runBlindTrialsForSeason, runFootballBlindWalkforwardBacktest, wilsonLower
} from '../../src/intelligence/football-blind-walkforward-backtest.js';

// CEO directive (2026-09-12, verbatim): "coger años de histórico de apuestas, a través de
// resultados, y el sistema crear apuestas sin saber el resultado, luego lo comprueba como si
// fuese un ficticio para avanzar y experimentar." These tests build a small but real chronological
// league history (via the SAME football-library.js storage global-football-backfill.js already
// writes to in production) and verify the walk-forward engine only ever uses fixtures that
// finished strictly before the one being predicted, then checks the prediction against the real
// recorded goals -- never the other way around.

function memoryKv() {
  const values = new Map();
  return { async get(key) { return values.has(key) ? values.get(key) : null; }, async put(key, value) { values.set(key, value); } };
}
function env() { return { LIVE_KV: memoryKv() }; }

const COMPETITION = 'api-football:league:39';
const SEASON = '2024';

async function seedFixture(e, { id, date, home, away, homeGoals, awayGoals }) {
  return upsertLibraryEntity(e, {
    type: 'fixture', provider: 'api-football', externalId: id, canonicalId: `api-football:fixture:${id}`,
    competitionId: COMPETITION, season: SEASON, name: `${home} vs ${away}`, observedAt: date,
    data: {
      date, status: { short: 'FT' }, teamIds: [home, away], homeTeamId: home, awayTeamId: away,
      goals: { home: homeGoals, away: awayGoals }
    }
  });
}

test('finishedGoals only accepts real finished statuses with real numeric goals', () => {
  assert.deepEqual(finishedGoals({ data: { status: { short: 'FT' }, goals: { home: 2, away: 1 } } }), { home: 2, away: 1, total: 3 });
  assert.equal(finishedGoals({ data: { status: { short: 'NS' }, goals: { home: null, away: null } } }), null);
  assert.equal(finishedGoals({ data: { status: { short: 'FT' }, goals: { home: null, away: 1 } } }), null);
});

test('teamRollingPriors is built purely from the supplied prior fixtures, never anything else', () => {
  const teamId = 'api-football:team:1';
  const prior = [
    { data: { homeTeamId: teamId, awayTeamId: 'x', goals: { home: 2, away: 1, total: 3 }, status: { short: 'FT' } } },
    { data: { homeTeamId: 'x', awayTeamId: teamId, goals: { home: 0, away: 0, total: 0 }, status: { short: 'FT' } } }
  ];
  const priors = teamRollingPriors(prior, teamId);
  assert.equal(priors.matches, 2);
  assert.equal(priors.bttsRate, 0.5);
  assert.equal(priors.winRate, 0.5);
});

test('blindPrediction refuses to predict below the minimum real sample, instead of guessing on thin data', () => {
  const thin = { matches: 2, bttsRate: 1, over25Rate: 1, winRate: 1 };
  const deep = { matches: 20, bttsRate: 0.6, over25Rate: 0.6, winRate: 0.6 };
  assert.equal(blindPrediction(thin, deep, 8), null);
  assert.notEqual(blindPrediction(deep, deep, 8), null);
});

test('actualOutcome reads only the real recorded goals, never a prediction', () => {
  assert.deepEqual(actualOutcome({ home: 2, away: 1, total: 3 }), { BTTS: 'YES', OVER_2_5: 'OVER', MATCH_WINNER: 'HOME' });
  assert.deepEqual(actualOutcome({ home: 0, away: 0, total: 0 }), { BTTS: 'NO', OVER_2_5: 'UNDER', MATCH_WINNER: 'DRAW' });
});

test('runBlindTrialsForSeason never uses a fixture to predict itself or an earlier fixture (no look-ahead)', async () => {
  const e = env();
  const A = 'api-football:team:A', B = 'api-football:team:B', C = 'api-football:team:C', D = 'api-football:team:D';
  // 10 warm-up fixtures for A and B (alternating home/away) establish real rolling form...
  for (let i = 0; i < 10; i++) {
    await seedFixture(e, { id: `warm-ab-${i}`, date: `2024-01-${String(i + 1).padStart(2, '0')}T18:00:00.000Z`, home: A, away: B, homeGoals: 2, awayGoals: 1 });
  }
  for (let i = 0; i < 10; i++) {
    await seedFixture(e, { id: `warm-cd-${i}`, date: `2024-02-${String(i + 1).padStart(2, '0')}T18:00:00.000Z`, home: C, away: D, homeGoals: 0, awayGoals: 0 });
  }
  // ...then the real fixture under test, dated after all warm-up fixtures.
  await seedFixture(e, { id: 'target-1', date: '2024-03-01T18:00:00.000Z', home: A, away: C, homeGoals: 3, awayGoals: 0 });
  const trials = await runBlindTrialsForSeason(e, COMPETITION, SEASON, { minSample: 8 });
  const target = trials.filter(t => t.fixtureId === 'api-football:fixture:target-1');
  assert.ok(target.length > 0, 'the fixture with enough real prior history produced blind trials');
  for (const trial of target) {
    assert.equal(trial.sampleHome, 10);
    assert.equal(trial.sampleAway, 10);
  }
  const bttsTrial = target.find(t => t.market === 'BTTS');
  assert.equal(bttsTrial.actualPick, 'NO');
  const over25Trial = target.find(t => t.market === 'OVER_2_5');
  assert.equal(over25Trial.actualPick, 'OVER');
});

test('wilsonLower is a real lower-confidence bound, never a raw hit rate presented as certainty', () => {
  assert.ok(wilsonLower(8, 10) < 0.8);
  assert.equal(wilsonLower(0, 0), 0);
});

test('runFootballBlindWalkforwardBacktest requires at least one real competition+season and fails closed otherwise', async () => {
  const result = await runFootballBlindWalkforwardBacktest(env(), {});
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'AT_LEAST_ONE_COMPETITION_SEASON_REQUIRED');
});

test('runFootballBlindWalkforwardBacktest produces a real, chronological leaderboard from seeded history', async () => {
  const e = env();
  const A = 'api-football:team:A', B = 'api-football:team:B';
  for (let i = 0; i < 60; i++) {
    const homeGoals = i % 3 === 0 ? 0 : 2, awayGoals = i % 3 === 0 ? 0 : 1;
    await seedFixture(e, { id: `m-${i}`, date: `2024-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}T18:00:00.000Z`, home: i % 2 === 0 ? A : B, away: i % 2 === 0 ? B : A, homeGoals, awayGoals });
  }
  const result = await runFootballBlindWalkforwardBacktest(e, { competitionSeasons: [{ competitionId: COMPETITION, season: SEASON }], minSample: 8, minTrain: 5, minHoldout: 2 });
  assert.equal(result.ok, true);
  assert.ok(result.totalTrials > 0);
  assert.equal(result.safety.noFabricatedOdds, true);
  assert.equal(result.safety.noLookahead, true);
});
