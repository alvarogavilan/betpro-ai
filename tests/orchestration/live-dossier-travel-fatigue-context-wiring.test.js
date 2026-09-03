import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';
import { upsertPrivateStadiumContext } from '../../src/intelligence/private-stadium-context.js';

// Companion to tests/orchestration/live-dossier-referee-venue-context-wiring.test.js: proves the
// real away-team travel-distance context (great-circle km between the away team's own most
// recent real home venue and this fixture's real venue) reaches a real LIVE canonical pick's
// dossier -- seeded through the real ingestion functions and read back through the real,
// unmodified liveLane()/buildLiveCanonicalPick.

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
    fixtureId: 700123,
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

test('a real LIVE candidate dossier carries a real away-team travel-distance context through liveLane end to end', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  // Barcelona's (id 42) own most recent real home fixture, at Camp Nou -- real ingested
  // season-fixtures data, same as production.
  await ingestSeasonFixtures(env, [{
    fixture: { id: 1, date: '2026-01-10T20:00:00Z', status: { short: 'FT' }, venue: { id: 555, name: 'Camp Nou', city: 'Barcelona' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 42, name: 'Barcelona' }, away: { id: 43, name: 'Sevilla' } },
    goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } }
  }], { leagueId: 1, season: 2026 });
  await upsertPrivateStadiumContext(env, { venueId: 555, name: 'Camp Nou', city: 'Barcelona', lat: 41.3809, lon: 2.1228 });
  await upsertPrivateStadiumContext(env, { venueId: 999, name: 'Santiago Bernabeu', city: 'Madrid', lat: 40.4531, lon: -3.6883 });

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const travelFatigueContext = pick.dossier.evidence.sporting.scheduledFixture.travelFatigueContext;

  assert.equal(travelFatigueContext.available, true);
  assert.equal(travelFatigueContext.origin.venueId, 'api-football:venue:555');
  assert.equal(travelFatigueContext.destination.venueId, 'api-football:venue:999');
  assert.ok(travelFatigueContext.distanceKm > 480 && travelFatigueContext.distanceKm < 520, `expected ~500km, got ${travelFatigueContext.distanceKm}`);
  assert.equal(travelFatigueContext.timezoneShiftHours.available, false);
  assert.equal(travelFatigueContext.timezoneShiftHours.reason, 'NO_VERIFIED_VENUE_TIMEZONE_DATA');

  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('a LIVE dossier still builds fine, with honest available:false context, when the away team\'s home venue is not yet indexed', async () => {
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
  const travelFatigueContext = pick.dossier.evidence.sporting.scheduledFixture.travelFatigueContext;
  assert.equal(travelFatigueContext.available, false);
  assert.equal(travelFatigueContext.reason, 'AWAY_TEAM_HOME_VENUE_NOT_YET_INDEXED');
  assert.equal(pick.dossier.committee.approved, true);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without a travelFatigueContext (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEvent(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.pick.dossier.evidence.sporting.scheduledFixture.travelFatigueContext, null);
});
