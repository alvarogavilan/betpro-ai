const test = require('node:test');
const assert = require('node:assert/strict');
const { joinIntelligenceEvidence } = require('../../src/intelligence/intelligence-evidence-join');

// Real venue-specific head-to-head (private-venue-head-to-head-context.js's aggregation, mirrored
// inline in intelligence-evidence-join.js's fetchVenueHeadToHeadContext -- see
// tests/intelligence/venue-head-to-head-context-evidence-wiring.test.js for that CommonJS/ESM
// agreement proof) must reach the human-reviewed PREMATCH thesis/risks text end-to-end, seeded
// through the real ingestSeasonFixtures warehouse function, never fabricated when unavailable.

const kickoff = '2026-07-14T20:00:00.000Z';
const VENUE_ID = 777;

function fixtureRow(id, homeId, home, awayId, away, homeGoals = null, awayGoals = null, status = 'NS', date = kickoff) {
  return {
    fixture: { id, date, status: { short: status }, venue: { id: VENUE_ID, name: 'Estadio Villamarin' }, referee: 'Referee Name' },
    league: { id: 10, name: 'Test League', season: 2026 },
    teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } },
    goals: { home: homeGoals, away: awayGoals }
  };
}
function response(rows) { return { ok: true, status: 200, json: async () => ({ response: rows }) }; }
function realOpportunity(overrides = {}) {
  return {
    eventId: 'odds-event-venue-h2h', homeTeam: 'Real Betis', awayTeam: 'Sevilla', kickoff,
    status: 'PRE_MATCH', market: 'match_winner', selection: 'home', modelProbabilityPct: 55,
    fairOdd: 1.82, expectedValue: 10, expectedEdge: 5,
    availableOdds: [{ bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T19:55:00.000Z' }],
    bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T19:55:00.000Z' },
    ...overrides
  };
}
function apiEnv() { return { BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds' }; }
function fakeKv() {
  const store = new Map();
  return { store, async get(key, options) { const raw = store.get(key); if (raw === undefined) return null; return options?.type === 'json' ? JSON.parse(raw) : raw; }, async put(key, value) { store.set(key, value); } };
}
function fetchImpl(url) {
  const parsed = new URL(url);
  if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([fixtureRow(100, 1, 'Real Betis', 2, 'Sevilla')]);
  if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return response([fixtureRow(1, 1, 'Real Betis', 3, 'Team A', 2, 0, 'FT')]);
  if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return response([fixtureRow(3, 2, 'Sevilla', 5, 'Team C', 0, 1, 'FT')]);
  if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([]);
  throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
}

test('a real venue-specific head-to-head record reaches the PREMATCH thesis and risks end-to-end', async () => {
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = fakeKv();
  const env = { ...apiEnv(), LIVE_KV: kv };

  // Two real completed matches between Real Betis (1) and Sevilla (2) at this exact venue (777) --
  // Real Betis's real record there: 1 win, 1 loss.
  await warehouse.ingestSeasonFixtures(env, [
    { fixture: { id: 900, date: '2023-01-01T20:00:00Z', status: { short: 'FT' }, venue: { id: VENUE_ID, name: 'Estadio Villamarin' } }, league: { id: 10, season: 2023 }, teams: { home: { id: 1, name: 'Real Betis' }, away: { id: 2, name: 'Sevilla' } }, goals: { home: 2, away: 0 }, score: { fulltime: { home: 2, away: 0 } } },
    { fixture: { id: 901, date: '2024-01-01T20:00:00Z', status: { short: 'FT' }, venue: { id: VENUE_ID, name: 'Estadio Villamarin' } }, league: { id: 10, season: 2024 }, teams: { home: { id: 2, name: 'Sevilla' }, away: { id: 1, name: 'Real Betis' } }, goals: { home: 3, away: 1 }, score: { fulltime: { home: 3, away: 1 } } }
  ], { leagueId: 10, season: 2024 });

  const result = await joinIntelligenceEvidence([realOpportunity()], env, fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  const venueHeadToHeadContext = enriched.sportingAnalysis.scheduledFixture.venueHeadToHeadContext;
  assert.equal(venueHeadToHeadContext.available, true);
  assert.equal(venueHeadToHeadContext.sampleSize, 2);
  assert.deepEqual(venueHeadToHeadContext.record, { wins: 1, draws: 0, losses: 1, goalsFor: 3, goalsAgainst: 3, averageGoalsFor: 1.5, averageGoalsAgainst: 1.5 });
  assert.match(enriched.sportingThesis, /En este estadio exacto, el local acumula 1V-0E-1D en 2 partidos reales frente a este rival \(goles 3-3\)/);
  assert.ok(enriched.risks.some(risk => risk.includes('historial directo específico en este estadio') && risk.includes('2 partido')));
});

test('honest degradation: no real venue-specific history reported, and the thesis/risks add no fabricated clause', async () => {
  const env = apiEnv();
  const result = await joinIntelligenceEvidence([realOpportunity({ eventId: 'no-venue-history' })], env, fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  // No LIVE_KV at all: fetchVenueHeadToHeadContext returns null (same honest degradation as
  // fetchVenueContext/fetchRefereeContext/fetchTravelFatigueContext do without a KV binding).
  assert.equal(enriched.sportingAnalysis.scheduledFixture.venueHeadToHeadContext, null);
  assert.ok(!enriched.sportingThesis.includes('En este estadio exacto'));
  assert.ok(!enriched.risks.some(risk => risk.includes('historial directo específico en este estadio')));
});
