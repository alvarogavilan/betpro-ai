import { getLibraryEntity, getLibraryIndex } from './football-library.js';

// P0 2026-09-12 (explicit CEO request): "coger años de histórico de apuestas, a través de
// resultados, y el sistema crear apuestas sin saber el resultado, luego lo comprueba como si
// fuese un ficticio para avanzar y experimentar" -- a genuine blind, chronological walk-forward
// experiment over REAL historical results already collected by global-football-backfill.js /
// football-library.js (never fabricated odds, never fabricated results). For every real finished
// fixture, in date order, only fixtures that finished STRICTLY BEFORE it are ever used to build
// the prediction for it -- the fixture's own real result is looked up only AFTER the prediction
// is fixed, exactly like a real bettor would experience it, then immediately checked. No odds are
// used or required: this validates PROBABILITY/OUTCOME calibration (which leagues, teams, markets
// the model already reads reality correctly for), not price value -- that layer can only be added
// once real Bet365 observation history itself spans a comparable window (rapid-sports-evidence-
// backtest.js already does the price-aware equivalent for table tennis/esports, where our own
// Bet365 mirror has been running long enough to have real historical quotes).

const text = v => String(v ?? '').trim();
const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const MARKETS = ['BTTS', 'OVER_2_5', 'MATCH_WINNER'];

function finishedGoals(fixture = {}) {
  const status = text(fixture?.data?.status?.short).toUpperCase();
  if (!FINISHED_STATUSES.has(status)) return null;
  const home = num(fixture?.data?.goals?.home), away = num(fixture?.data?.goals?.away);
  return home === null || away === null ? null : { home, away, total: home + away };
}
function fixtureDateMs(fixture = {}) { return Date.parse(text(fixture?.data?.date || fixture?.observedAt) || ''); }

// Reads each id with an explicitly-known type ('fixture') rather than deriving the type from the
// canonicalId string -- real production canonicalIds (global-football-backfill.js's
// fixtureEntity) are shaped "api-football:fixture:<id>", so a naive split(':')[0] on the id
// itself yields the provider name, not the type, and would silently miss every real fixture. A
// season index also mixes in team/referee canonicalIds; requesting them with type='fixture'
// simply misses (filtered out below) rather than mis-resolving.
async function readEntitiesAsFixtures(env, ids = []) {
  const fixtures = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await Promise.all(ids.slice(i, i + 50).map(id => getLibraryEntity(env, 'fixture', id)));
    fixtures.push(...batch.filter(item => item?.type === 'fixture' && finishedGoals(item)));
  }
  return fixtures;
}

async function readSeasonFixtures(env, competitionId, season) {
  const ids = await getLibraryIndex(env, 'season', `${competitionId}:${season}`);
  const fixtures = await readEntitiesAsFixtures(env, ids);
  return fixtures.sort((a, b) => fixtureDateMs(a) - fixtureDateMs(b));
}

async function readTeamHistory(env, teamId, beforeMs) {
  const ids = await getLibraryIndex(env, 'team-fixtures', teamId);
  const fixtures = await readEntitiesAsFixtures(env, ids);
  return fixtures.filter(item => { const ms = fixtureDateMs(item); return Number.isFinite(ms) && ms < beforeMs; }).sort((a, b) => fixtureDateMs(a) - fixtureDateMs(b));
}

// Real rolling priors for one team, built ONLY from fixtures that already finished before the
// fixture being predicted -- never the fixture itself, never anything later.
function teamRollingPriors(priorFixtures = [], teamId) {
  const n = priorFixtures.length;
  if (!n) return { matches: 0, bttsRate: null, over25Rate: null, winRate: null };
  let btts = 0, over25 = 0, wins = 0;
  for (const fixture of priorFixtures) {
    const goals = finishedGoals(fixture);
    const isHome = fixture.data.homeTeamId === teamId;
    const own = isHome ? goals.home : goals.away, opp = isHome ? goals.away : goals.home;
    if (own > 0 && opp > 0) btts++;
    if (goals.total > 2.5) over25++;
    if (own > opp) wins++;
  }
  return { matches: n, bttsRate: btts / n, over25Rate: over25 / n, winRate: wins / n };
}

function blindPrediction(homePriors, awayPriors, minSample) {
  if (homePriors.matches < minSample || awayPriors.matches < minSample) return null;
  const btts = (homePriors.bttsRate + awayPriors.bttsRate) / 2;
  const over25 = (homePriors.over25Rate + awayPriors.over25Rate) / 2;
  const homeWinLean = homePriors.winRate, awayWinLean = awayPriors.winRate;
  const winnerPick = homeWinLean === awayWinLean ? null : homeWinLean > awayWinLean ? 'HOME' : 'AWAY';
  return {
    BTTS: { pick: btts > 0.5 ? 'YES' : 'NO', probability: btts > 0.5 ? btts : 1 - btts },
    OVER_2_5: { pick: over25 > 0.5 ? 'OVER' : 'UNDER', probability: over25 > 0.5 ? over25 : 1 - over25 },
    MATCH_WINNER: winnerPick ? { pick: winnerPick, probability: Math.max(homeWinLean, awayWinLean) } : null
  };
}

function actualOutcome(goals) {
  return {
    BTTS: goals.home > 0 && goals.away > 0 ? 'YES' : 'NO',
    OVER_2_5: goals.total > 2.5 ? 'OVER' : 'UNDER',
    MATCH_WINNER: goals.home === goals.away ? 'DRAW' : goals.home > goals.away ? 'HOME' : 'AWAY'
  };
}

// A blind "fictitious bet" per fixture per market: fixed BEFORE its real result is consulted,
// then checked against that real result the instant it is (both already sit in the same finished
// fixture row -- the prediction step never reads goals/score, only the rolling priors object).
async function runBlindTrialsForSeason(env, competitionId, season, options = {}) {
  const minSample = Math.max(1, Number(options.minSample) || 8);
  const seasonFixtures = await readSeasonFixtures(env, competitionId, season);
  const teamHistoryCache = new Map();
  const trials = [];
  for (const fixture of seasonFixtures) {
    const goals = finishedGoals(fixture);
    const kickoffMs = fixtureDateMs(fixture);
    const homeId = fixture.data.homeTeamId, awayId = fixture.data.awayTeamId;
    if (!homeId || !awayId || !Number.isFinite(kickoffMs)) continue;
    const homeCacheKey = `${homeId}:${kickoffMs}`, awayCacheKey = `${awayId}:${kickoffMs}`;
    if (!teamHistoryCache.has(homeCacheKey)) teamHistoryCache.set(homeCacheKey, await readTeamHistory(env, homeId, kickoffMs));
    if (!teamHistoryCache.has(awayCacheKey)) teamHistoryCache.set(awayCacheKey, await readTeamHistory(env, awayId, kickoffMs));
    const homePriors = teamRollingPriors(teamHistoryCache.get(homeCacheKey), homeId);
    const awayPriors = teamRollingPriors(teamHistoryCache.get(awayCacheKey), awayId);
    const prediction = blindPrediction(homePriors, awayPriors, minSample);
    if (!prediction) continue;
    const outcome = actualOutcome(goals);
    for (const market of MARKETS) {
      const call = prediction[market];
      if (!call) continue;
      trials.push({
        fixtureId: fixture.canonicalId, competitionId, season, date: fixture.data.date,
        homeTeamId: homeId, awayTeamId: awayId, market, predictedPick: call.pick,
        predictedProbability: call.probability, actualPick: outcome[market],
        correct: call.pick === outcome[market], sampleHome: homePriors.matches, sampleAway: awayPriors.matches
      });
    }
  }
  return trials;
}

function wilsonLower(wins, n, z = 1.96) {
  if (!n) return 0;
  const p = wins / n, z2 = z * z, den = 1 + z2 / n, centre = p + z2 / (2 * n), spread = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return Math.max(0, (centre - spread) / den);
}
function evaluateGroup(key, rows, options = {}) {
  const n = rows.length, hits = rows.filter(r => r.correct).length, hitRate = n ? hits / n : null, lower95 = n ? wilsonLower(hits, n) : null;
  const minTrain = Number(options.minTrain) || 30, minHoldout = Number(options.minHoldout) || 10;
  const holdoutSize = Math.max(1, Math.floor(n * (Number(options.holdoutFraction) || 0.2)));
  const train = n > holdoutSize ? rows.slice(0, n - holdoutSize) : [], holdout = n > holdoutSize ? rows.slice(n - holdoutSize) : [];
  const trainHits = train.filter(r => r.correct).length, holdoutHits = holdout.filter(r => r.correct).length;
  const trainHitRate = train.length ? trainHits / train.length : null, holdoutHitRate = holdout.length ? holdoutHits / holdout.length : null;
  const ready = train.length >= minTrain && holdout.length >= minHoldout;
  return {
    key, samples: n, hits, hitRate, lower95,
    train: { samples: train.length, hitRate: trainHitRate }, holdout: { samples: holdout.length, hitRate: holdoutHitRate },
    evidenceReady: ready, blockers: [...(train.length < minTrain ? ['INSUFFICIENT_TRAIN_SAMPLE'] : []), ...(holdout.length < minHoldout ? ['INSUFFICIENT_HOLDOUT_SAMPLE'] : [])]
  };
}
function groupBy(trials, keyFn) {
  const map = new Map();
  for (const trial of trials) { const key = keyFn(trial); if (!map.has(key)) map.set(key, []); map.get(key).push(trial); }
  return map;
}
function buildLeaderboard(trials, options) {
  const byMarket = [...groupBy(trials, t => `${t.competitionId}|${t.market}`)].map(([key, rows]) => evaluateGroup(key, rows, options));
  const byTeam = [...groupBy(trials, t => `${t.homeTeamId}|${t.market}`)].map(([key, rows]) => evaluateGroup(key, rows, options));
  const sortReady = list => list.sort((a, b) => (b.evidenceReady - a.evidenceReady) || (b.lower95 ?? -1) - (a.lower95 ?? -1) || (b.samples - a.samples));
  return { byCompetitionMarket: sortReady(byMarket), byTeamMarket: sortReady(byTeam) };
}

async function runFootballBlindWalkforwardBacktest(env = {}, options = {}) {
  const competitionSeasons = Array.isArray(options.competitionSeasons) ? options.competitionSeasons : [];
  if (!competitionSeasons.length) return { ok: false, reason: 'AT_LEAST_ONE_COMPETITION_SEASON_REQUIRED', trials: [] };
  const allTrials = [];
  const perSeason = [];
  for (const { competitionId, season } of competitionSeasons) {
    if (!competitionId || !season) continue;
    const trials = await runBlindTrialsForSeason(env, competitionId, season, options);
    allTrials.push(...trials);
    perSeason.push({ competitionId, season, trials: trials.length });
  }
  const leaderboard = buildLeaderboard(allTrials, options);
  const readyGroups = [...leaderboard.byCompetitionMarket, ...leaderboard.byTeamMarket].filter(g => g.evidenceReady);
  return {
    ok: true, schemaVersion: 1, model: 'football-blind-walkforward-backtest-v1',
    generatedAt: new Date(Number(options.nowMs ?? Date.now())).toISOString(),
    method: 'CHRONOLOGICAL_WALK_FORWARD_NO_LOOKAHEAD_NO_FABRICATED_DATA',
    perSeason, totalTrials: allTrials.length, readyGroups: readyGroups.length,
    modelReady: readyGroups.length > 0, leaderboard,
    blockers: allTrials.length ? [] : ['NO_ELIGIBLE_TRIALS_FROM_REAL_HISTORY'],
    safety: { noFabricatedOdds: true, noFabricatedResults: true, noLookahead: true, priceAwareBacktestPendingRealBet365History: true }
  };
}

export {
  finishedGoals, fixtureDateMs, readSeasonFixtures, readTeamHistory, teamRollingPriors,
  blindPrediction, actualOutcome, runBlindTrialsForSeason, wilsonLower, evaluateGroup,
  buildLeaderboard, runFootballBlindWalkforwardBacktest, MARKETS
};
export default { runFootballBlindWalkforwardBacktest };
