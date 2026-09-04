import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';

// Companion to tests/orchestration/live-dossier-referee-venue-context-wiring.test.js and
// tests/intelligence/team-season-statistics-evidence-wiring.test.js, for the LIVE lane: proves
// the real official per-team-season aggregates (private-team-season-statistics-context.js,
// backed by private-team-season-statistics-backfill.js's real /teams/statistics calls) reach a
// real LIVE canonical pick's dossier -- seeded through the real
// upsertTeamSeasonStatisticsContext(), read back through the real, unmodified
// liveLane()/buildLiveCanonicalPick.

function kv() {
  const values = new Map();
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); } };
}

const NOW_ISO = new Date().toISOString();

const selectedCandidate = {
  market: 'total_goals_live', selection: 'over', line: 2.5, period: 'live',
  bet365Verified: true, selectionEligible: true,
  modelProbability: 0.58, edge: 0.06, expectedValue: 0.07, confidence: 72, opportunityScore: 80
};

const liveQuotes = [
  { bookmaker: 'Bet365', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.95, timestamp: NOW_ISO },
  { bookmaker: 'Marathonbet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.90, timestamp: NOW_ISO },
  { bookmaker: 'Unibet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.92, timestamp: NOW_ISO }
];

function liveEventWithLeagueSeason() {
  return {
    fixtureId: 700456,
    competition: 'Premier League',
    competitionId: 39,
    season: 2025,
    homeTeam: 'Manchester United',
    awayTeam: 'Arsenal',
    homeTeamId: '33',
    awayTeamId: '42',
    minute: 40,
    scoreline: { home: 1, away: 0, total: 1 },
    radar: {
      bestVerifiedMarket: selectedCandidate,
      rankedVerifiedMarkets: [selectedCandidate],
      values: { home: { shotsOnTarget: 5, totalShots: 12, corners: 6, possession: 55 }, away: { shotsOnTarget: 3, totalShots: 8, corners: 3, possession: 45 } },
      dominantSide: 'home', momentumScore: 66, signalCount: 4,
      signals: ['shotsOnTarget:home', 'xg:home', 'corners:home', 'dangerousAttacks:home'],
      suggestedThesis: 'Manchester United presenta presion observable respaldada por 4 senales estadisticas en directo.'
    }
  };
}

const profiles = [
  { name: 'Manchester United', teamId: '33', matches: 20, source: 'teamProfiles' },
  { name: 'Arsenal', teamId: '42', matches: 20, source: 'teamProfiles' }
];

test('a real LIVE candidate dossier carries real per-team-season official aggregates through liveLane end to end', async () => {
  const context = await import('../../src/intelligence/private-team-season-statistics-context.js');
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };

  const homeRaw = {
    team: { id: 33 },
    fixtures: { played: { home: 10, away: 9, total: 19 }, wins: { home: 7, away: 4, total: 11 }, draws: { home: 2, away: 3, total: 5 }, loses: { home: 1, away: 2, total: 3 } },
    clean_sheet: { home: 5, away: 3, total: 8 },
    failed_to_score: { home: 1, away: 2, total: 3 }
  };
  const awayRaw = {
    team: { id: 42 },
    fixtures: { played: { home: 9, away: 10, total: 19 }, wins: { home: 5, away: 6, total: 11 }, draws: { home: 3, away: 2, total: 5 }, loses: { home: 1, away: 2, total: 3 } },
    clean_sheet: { home: 4, away: 4, total: 8 },
    failed_to_score: { home: 2, away: 1, total: 3 }
  };
  await context.upsertTeamSeasonStatisticsContext(env, { teamId: 33, leagueId: 39, season: 2025, raw: homeRaw });
  await context.upsertTeamSeasonStatisticsContext(env, { teamId: 42, leagueId: 39, season: 2025, raw: awayRaw });
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEventWithLeagueSeason()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const sporting = pick.dossier.evidence.sporting;

  assert.equal(sporting.homeSeasonStatistics.available, true);
  assert.deepEqual(sporting.homeSeasonStatistics.fixtures.played, { home: 10, away: 9, total: 19 });
  assert.equal(sporting.awaySeasonStatistics.available, true);
  assert.deepEqual(sporting.awaySeasonStatistics.cleanSheet, { home: 4, away: 4, total: 8 });

  // The committee gate itself is untouched by this enrichment.
  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('a LIVE dossier still builds fine, with an honest not-yet-backfilled context, when no team-season-statistics record exists yet', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEventWithLeagueSeason()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  const { pick } = result.results[0].result;
  const sporting = pick.dossier.evidence.sporting;
  assert.equal(sporting.homeSeasonStatistics.available, false);
  assert.equal(sporting.homeSeasonStatistics.reason, 'NOT_YET_BACKFILLED');
  assert.equal(sporting.awaySeasonStatistics.available, false);
  assert.equal(pick.dossier.committee.approved, true);
});

test('a live event with no resolvable real league/season never guesses one -- context stays honestly unattached', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));
  const event = liveEventWithLeagueSeason();
  delete event.competitionId; delete event.season;

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [event] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  const { pick } = result.results[0].result;
  const sporting = pick.dossier.evidence.sporting;
  assert.equal(sporting.homeSeasonStatistics, null);
  assert.equal(sporting.awaySeasonStatistics, null);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without season-statistics context (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEventWithLeagueSeason(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  const sporting = built.pick.dossier.evidence.sporting;
  assert.equal(sporting.homeSeasonStatistics, null);
  assert.equal(sporting.awaySeasonStatistics, null);
});
