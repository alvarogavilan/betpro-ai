import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';

// Companion to tests/orchestration/live-dossier-referee-venue-context-wiring.test.js and
// tests/orchestration/live-dossier-travel-fatigue-context-wiring.test.js: proves the real
// venue-specific head-to-head record (private-venue-head-to-head-context.js's aggregation) also
// reaches a real LIVE canonical pick's dossier -- seeded through the real ingestSeasonFixtures
// function and read back through the real, unmodified liveLane()/buildLiveCanonicalPick.

function kv() {
  const values = new Map();
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); } };
}

const NOW_ISO = new Date().toISOString();
const VENUE_ID = 999;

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
    fixtureId: 700124,
    competition: 'La Liga',
    homeTeam: 'Real Madrid',
    awayTeam: 'Barcelona',
    homeTeamId: '541',
    awayTeamId: '42',
    minute: 62,
    scoreline: { home: 1, away: 1, total: 2 },
    venueId: VENUE_ID,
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

test('a real LIVE candidate dossier carries a real venue-specific head-to-head record through liveLane end to end', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  // Two real completed matches between Real Madrid (541) and Barcelona (42) at this exact venue
  // (999) -- Real Madrid's real record there: 1 win, 1 draw.
  await ingestSeasonFixtures(env, [
    { fixture: { id: 1, date: '2023-01-01T20:00:00Z', status: { short: 'FT' }, venue: { id: VENUE_ID, name: 'Santiago Bernabeu' } }, league: { id: 1, name: 'La Liga', country: 'Spain', season: 2023 }, teams: { home: { id: 541, name: 'Real Madrid' }, away: { id: 42, name: 'Barcelona' } }, goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } } },
    { fixture: { id: 2, date: '2024-01-01T20:00:00Z', status: { short: 'FT' }, venue: { id: VENUE_ID, name: 'Santiago Bernabeu' } }, league: { id: 1, name: 'La Liga', country: 'Spain', season: 2024 }, teams: { home: { id: 42, name: 'Barcelona' }, away: { id: 541, name: 'Real Madrid' } }, goals: { home: 1, away: 1 }, score: { fulltime: { home: 1, away: 1 } } }
  ], { leagueId: 1, season: 2024 });

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const venueHeadToHeadContext = pick.dossier.evidence.sporting.scheduledFixture.venueHeadToHeadContext;

  assert.equal(venueHeadToHeadContext.available, true);
  assert.equal(venueHeadToHeadContext.venueId, 'api-football:venue:999');
  assert.equal(venueHeadToHeadContext.homeTeamId, 'api-football:team:541');
  assert.equal(venueHeadToHeadContext.awayTeamId, 'api-football:team:42');
  assert.equal(venueHeadToHeadContext.sampleSize, 2);
  assert.deepEqual(venueHeadToHeadContext.record, { wins: 1, draws: 1, losses: 0, goalsFor: 3, goalsAgainst: 2, averageGoalsFor: 1.5, averageGoalsAgainst: 1 });

  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('a LIVE dossier still builds fine, with an honest available:false venue-specific record, when there is no real match history for this pair at this venue', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  const { pick } = result.results[0].result;
  const venueHeadToHeadContext = pick.dossier.evidence.sporting.scheduledFixture.venueHeadToHeadContext;
  assert.equal(venueHeadToHeadContext.available, false);
  assert.equal(venueHeadToHeadContext.reason, 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR');
  assert.equal(venueHeadToHeadContext.sampleSize, 0);
  assert.equal(pick.dossier.committee.approved, true);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without a venueHeadToHeadContext (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEvent(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.pick.dossier.evidence.sporting.scheduledFixture.venueHeadToHeadContext, null);
});
