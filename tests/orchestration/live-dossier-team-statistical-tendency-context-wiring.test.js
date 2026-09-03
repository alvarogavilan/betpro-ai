import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';
import { ingestSeasonFixtures, ingestFixtureStatistics } from '../../src/intelligence/private-football-warehouse.js';

// Companion to tests/orchestration/live-dossier-travel-fatigue-context-wiring.test.js: proves the
// real per-team corners/shots/cards statistical-tendency context (pure aggregation over already-
// ingested /fixtures/statistics + /fixtures/events, zero new API calls) reaches a real LIVE
// canonical pick's dossier -- seeded through the real ingestion functions and read back through
// the real, unmodified liveLane()/buildLiveCanonicalPick.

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

function liveEvent() {
  return {
    fixtureId: 700456,
    competition: 'La Liga',
    homeTeam: 'Real Madrid',
    awayTeam: 'Barcelona',
    homeTeamId: '541',
    awayTeamId: '42',
    minute: 62,
    scoreline: { home: 1, away: 1, total: 2 },
    venueId: 999,
    venueName: 'Santiago Bernabeu',
    venueCity: 'Madrid',
    radar: {
      bestVerifiedMarket: selectedCandidate,
      rankedVerifiedMarkets: [selectedCandidate],
      values: { home: { shotsOnTarget: 5, totalShots: 12, corners: 6, possession: 55 }, away: { shotsOnTarget: 3, totalShots: 8, corners: 3, possession: 45 } },
      dominantSide: 'home', momentumScore: 66, signalCount: 4,
      signals: ['shotsOnTarget:home', 'xg:home', 'corners:home', 'dangerousAttacks:home'],
      suggestedThesis: 'Real Madrid presenta presion observable respaldada por 4 senales estadisticas en directo.'
    }
  };
}

const profiles = [
  { name: 'Real Madrid', teamId: '541', matches: 20, source: 'teamProfiles' },
  { name: 'Barcelona', teamId: '42', matches: 20, source: 'teamProfiles' }
];

test('a real LIVE candidate dossier carries a real home-team corners/shots/cards tendency context through liveLane end to end', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  await ingestSeasonFixtures(env, [{
    fixture: { id: 1, date: '2026-01-10T20:00:00Z', status: { short: 'FT' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 541, name: 'Real Madrid' }, away: { id: 43, name: 'Sevilla' } },
    goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } }
  }], { leagueId: 1, season: 2026 });
  await ingestFixtureStatistics(env, 1, [
    { team: { id: 541 }, statistics: [{ type: 'Corner Kicks', value: 7 }, { type: 'Total Shots', value: 16 }, { type: 'Shots on Goal', value: 6 }, { type: 'Yellow Cards', value: 1 }, { type: 'Red Cards', value: 0 }] }
  ], { source: 'test' });

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const homeStatisticalTendency = pick.dossier.evidence.sporting.scheduledFixture.homeStatisticalTendency;
  const awayStatisticalTendency = pick.dossier.evidence.sporting.scheduledFixture.awayStatisticalTendency;

  assert.equal(homeStatisticalTendency.available, true);
  assert.equal(homeStatisticalTendency.corners.perMatch, 7);
  assert.equal(homeStatisticalTendency.shots.total.perMatch, 16);
  assert.equal(homeStatisticalTendency.cards.total.perMatch, 1);
  // Barcelona has no indexed history at all in this test -- honest available:false, never guessed.
  assert.equal(awayStatisticalTendency.available, false);

  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without a statistical tendency context (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEvent(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.pick.dossier.evidence.sporting.scheduledFixture.homeStatisticalTendency, null);
  assert.equal(built.pick.dossier.evidence.sporting.scheduledFixture.awayStatisticalTendency, null);
});
