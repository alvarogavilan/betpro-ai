import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';

// Companion to tests/intelligence/referee-context-evidence-wiring.test.js,
// tests/intelligence/venue-context-evidence-wiring.test.js, and
// tests/intelligence/weather-context-evidence-wiring.test.js, for the LIVE lane: proves the real
// referee-card-tendency, venue-altitude, and per-fixture weather context already curated for
// PREMATCH also reach a real LIVE canonical pick's dossier -- seeded through the real ingestion
// functions (never a reimplemented mock) and read back through the real, unmodified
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

function liveEventWithRefereeAndVenue() {
  return {
    fixtureId: 700123,
    competition: 'La Liga',
    homeTeam: 'Real Sociedad',
    awayTeam: 'Villarreal',
    homeTeamId: '551',
    awayTeamId: '552',
    minute: 62,
    scoreline: { home: 1, away: 1, total: 2 },
    referee: 'Michael Oliver',
    venueId: 556,
    venueName: 'Estadio Hernando Siles',
    venueCity: 'La Paz',
    radar: {
      bestVerifiedMarket: selectedCandidate,
      rankedVerifiedMarkets: [selectedCandidate],
      values: { home: { shotsOnTarget: 5, totalShots: 12, corners: 6, possession: 55 }, away: { shotsOnTarget: 3, totalShots: 8, corners: 3, possession: 45 } },
      dominantSide: 'home', momentumScore: 66, signalCount: 4,
      signals: ['shotsOnTarget:home', 'xg:home', 'corners:home', 'dangerousAttacks:home'],
      suggestedThesis: 'Real Sociedad presenta presion observable respaldada por 4 senales estadisticas en directo.'
    }
  };
}

const profiles = [
  { name: 'Real Sociedad', teamId: '551', matches: 20, source: 'teamProfiles' },
  { name: 'Villarreal', teamId: '552', matches: 20, source: 'teamProfiles' }
];

test('a real LIVE candidate dossier carries real referee, venue, and weather context through liveLane end to end', async () => {
  const directory = await import('../../src/intelligence/private-football-directory.js');
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const stadiumContext = await import('../../src/intelligence/private-stadium-context.js');
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };

  // Real referee-card-tendency seed: three real indexed fixtures each carrying real ingested
  // events for "Michael Oliver" -- the exact same seeding path referee-context-evidence-wiring.test.js
  // uses to prove fetchRefereeContext (PREMATCH) reads what indexFixtureRows/ingestFixtureEvents write.
  const refereeFixtureRow = (id) => ({
    fixture: { id, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, referee: 'Michael Oliver' },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: 1, name: 'Alpha' }, away: { id: 2, name: 'Beta' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  });
  await directory.indexFixtureRows(env, [refereeFixtureRow(9001), refereeFixtureRow(9002), refereeFixtureRow(9003)]);
  // Real event `team.id` values matching the seeded fixtures' own homeTeamId (1) / awayTeamId (2)
  // above, so the LIVE dossier's refereeContext.homeAwaySplit (additive; see
  // private-referee-context.js's refereeCardTallyBySide) also gets a real, non-degraded sample.
  await warehouse.ingestFixtureEvents(env, 9001, [{ type: 'Card', detail: 'Yellow Card', team: { id: 1 } }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 9002, [{ type: 'Card', detail: 'Red Card', team: { id: 2 } }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 9003, [{ type: 'Goal', detail: 'Penalty', team: { id: 1 } }], { source: 'test' });

  // Real venue altitude context seed: exactly what private-venue-altitude-backfill.js persists.
  await stadiumContext.upsertPrivateStadiumContext(env, { venueId: 556, name: 'Estadio Hernando Siles', city: 'La Paz', country: 'Bolivia', elevationM: 3637 });

  // Real per-fixture weather seed: exactly what private-fixture-weather-backfill.js persists via
  // ingestFixtureWeather() -- the same fixture-detail record referee events are stored under.
  await warehouse.ingestFixtureWeather(env, 700123, { temperatureC: 11.4, windKph: 9, windDirectionDeg: 140, precipitationMm: 0, mode: 'forecast', observedAt: NOW_ISO }, { source: 'open-meteo' });

  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEventWithRefereeAndVenue()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const scheduledFixture = pick.dossier.evidence.sporting.scheduledFixture;

  assert.equal(scheduledFixture.referee, 'Michael Oliver');
  assert.equal(scheduledFixture.refereeContext.available, true);
  assert.equal(scheduledFixture.refereeContext.matchesWithRealEvents, 3);
  assert.deepEqual(scheduledFixture.refereeContext.totals, { yellowCards: 1, redCards: 1, penaltiesAwarded: 1 });

  // Additive real home/away card-bias split (private-referee-context.js's homeAwaySplit) reaches
  // the same LIVE dossier field automatically -- no LIVE-lane wiring change was needed since
  // getPrivateRefereeContext's own return object already carries it.
  assert.equal(scheduledFixture.refereeContext.homeAwaySplit.available, true);
  assert.equal(scheduledFixture.refereeContext.homeAwaySplit.matchesWithResolvedHomeAway, 3);
  assert.deepEqual(scheduledFixture.refereeContext.homeAwaySplit.totals.home, { yellowCards: 1, redCards: 0, penaltiesAwarded: 1 });
  assert.deepEqual(scheduledFixture.refereeContext.homeAwaySplit.totals.away, { yellowCards: 0, redCards: 1, penaltiesAwarded: 0 });

  assert.equal(scheduledFixture.venue.id, 556);
  assert.equal(scheduledFixture.venueContext.city, 'La Paz');
  assert.equal(scheduledFixture.venueContext.physical.altitudeBand, 'VERY_HIGH');
  assert.equal(scheduledFixture.venueContext.physical.elevationM, 3637);

  assert.equal(scheduledFixture.weatherContext.available, true);
  assert.equal(scheduledFixture.weatherContext.temperatureC, 11.4);
  assert.equal(scheduledFixture.weatherContext.windKph, 9);
  assert.equal(scheduledFixture.weatherContext.mode, 'forecast');

  // The committee gate itself is untouched by this enrichment -- still approved on real
  // homeForm/awayForm/market/live evidence exactly as before this wiring existed.
  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('a LIVE dossier still builds fine, with honest available:false context, when no referee/venue is known yet', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));
  const event = liveEventWithRefereeAndVenue();
  delete event.referee; delete event.venueId; delete event.venueName; delete event.venueCity;

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [event] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  const { pick } = result.results[0].result;
  const scheduledFixture = pick.dossier.evidence.sporting.scheduledFixture;
  assert.equal(scheduledFixture.referee, null);
  assert.equal(scheduledFixture.refereeContext.available, false);
  assert.equal(scheduledFixture.refereeContext.reason, 'REFEREE_NAME_REQUIRED');
  assert.equal(scheduledFixture.venue.id, null);
  assert.equal(scheduledFixture.venueContext, null);
  // Weather was never backfilled for this fixture in this test's KV -- getPrivateFixtureWeatherContext
  // must report an honest available:false, never a fabricated "clear skies" default.
  assert.equal(scheduledFixture.weatherContext.available, false);
  assert.equal(scheduledFixture.weatherContext.reason, 'FIXTURE_NOT_YET_INGESTED');
  assert.equal(pick.dossier.committee.approved, true);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without referee/venue/weather context (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEventWithRefereeAndVenue(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  const scheduledFixture = built.pick.dossier.evidence.sporting.scheduledFixture;
  assert.equal(scheduledFixture.refereeContext, null);
  assert.equal(scheduledFixture.venueContext, null);
  assert.equal(scheduledFixture.weatherContext, null);
});
