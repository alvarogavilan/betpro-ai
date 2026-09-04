const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchTeamStatisticalTendencyContext, buildThesis, buildRisks } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; private-team-statistical-tendency-context.js (the
// module that actually builds/curates this data) is ESM. fetchTeamStatisticalTendencyContext
// intentionally re-derives the same aggregation inline rather than importing it -- this proves
// they still agree on the wire format by seeding through the REAL ingestSeasonFixtures/
// ingestFixtureStatistics/ingestFixtureEvents functions and reading back through the CommonJS
// helper, not by comparing the reimplementation against itself.
test('fetchTeamStatisticalTendencyContext reads what the real warehouse ingestion writes, split by home/away venue', async () => {
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const fixtureRow = (id, date, homeId, awayId) => ({
    fixture: { id, date, status: { short: 'FT' } },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: homeId, name: 'Alpha' }, away: { id: awayId, name: 'Beta' } },
    goals: { home: 2, away: 1 },
    score: { fulltime: { home: 2, away: 1 } }
  });

  await warehouse.ingestSeasonFixtures(env, [
    fixtureRow(1, '2026-01-01T20:00:00Z', 10, 20),
    fixtureRow(2, '2026-01-08T20:00:00Z', 20, 10)
  ], { leagueId: 1, season: 2026 });
  await warehouse.ingestFixtureStatistics(env, 1, [
    { team: { id: 10 }, statistics: [{ type: 'Corner Kicks', value: 8 }, { type: 'Total Shots', value: 15 }, { type: 'Shots on Goal', value: 6 }, { type: 'Yellow Cards', value: 2 }, { type: 'Red Cards', value: 0 }] }
  ], { source: 'test' });
  await warehouse.ingestFixtureStatistics(env, 2, [
    { team: { id: 10 }, statistics: [{ type: 'Corner Kicks', value: 4 }, { type: 'Total Shots', value: 9 }, { type: 'Shots on Goal', value: 3 }, { type: 'Yellow Cards', value: 1 }, { type: 'Red Cards', value: 0 }] }
  ], { source: 'test' });

  const context = await fetchTeamStatisticalTendencyContext(env, 10);
  assert.ok(context, 'expected a real statistical tendency context to be computed');
  assert.equal(context.available, true);
  assert.equal(context.fixturesScanned, 2);
  assert.equal(context.corners.perMatch, 6);
  assert.equal(context.corners.home.perMatch, 8);
  assert.equal(context.corners.away.perMatch, 4);
  assert.equal(context.cards.total.perMatch, 1.5);
});

test('fetchTeamStatisticalTendencyContext degrades safely without throwing', async () => {
  assert.equal(await fetchTeamStatisticalTendencyContext({}, 10), null, 'no LIVE_KV binding');
  assert.equal(await fetchTeamStatisticalTendencyContext({ LIVE_KV: memoryKv() }, null), null, 'no team id');
  const neverIndexed = await fetchTeamStatisticalTendencyContext({ LIVE_KV: memoryKv() }, 9999);
  assert.equal(neverIndexed.available, false);
  assert.equal(neverIndexed.reason, 'NOT_ENOUGH_DATA');
  const corrupt = memoryKv({ 'private-football-warehouse:v1:team-history:api-football%3Ateam%3A10': 'not-json' });
  assert.equal(await fetchTeamStatisticalTendencyContext({ LIVE_KV: corrupt }, 10), null, 'malformed JSON must not throw');
});

const opportunity = { homeTeam: 'Alpha', awayTeam: 'Beta', market: 'match_winner', selection: 'home' };
const homeForm = { matches: 5, sampleSizeAvailable: 5, bands: { last5: { matches: 5 } } };
const awayForm = { matches: 5, sampleSizeAvailable: 5, bands: { last5: { matches: 5 } } };
const h2h = { matches: 4 };
const market = { bookmakerCount: 3, bet365Reference: { quoteTimestamp: new Date().toISOString() } };

test('buildThesis appends a real corners/shots/cards tendency clause only when real data is available', () => {
  const available = { home: { available: true, fixturesScanned: 10, corners: { perMatch: 5.5 }, shots: { total: { perMatch: 12 } }, cards: { total: { perMatch: 2.5 } } }, away: { available: false, reason: 'NOT_ENOUGH_DATA' } };
  // 8th positional arg is venueHeadToHeadContext (a sibling feature merged alongside this one) --
  // null here since this test is exercising the statisticalTendencyContext clause only.
  const thesisWithData = buildThesis(opportunity, homeForm, awayForm, h2h, null, null, null, null, available);
  assert.match(thesisWithData, /Tendencia estadística real de córners\/tiros\/tarjetas/);
  assert.match(thesisWithData, /5\.5 córners\/partido/);

  const thesisWithoutData = buildThesis(opportunity, homeForm, awayForm, h2h, null, null, null, null, { home: { available: false }, away: { available: false } });
  assert.doesNotMatch(thesisWithoutData, /Tendencia estadística real/);

  const thesisNoContextAtAll = buildThesis(opportunity, homeForm, awayForm, h2h);
  assert.doesNotMatch(thesisNoContextAtAll, /Tendencia estadística real/);
});

test('buildRisks flags a thin real corners/shots/cards sample without fabricating a claim when the context is simply unavailable', () => {
  const thinSample = { home: { available: true, matchesWithRealStatisticsData: 2 }, away: { available: true, matchesWithRealStatisticsData: 8 } };
  // 7th positional arg is venueHeadToHeadContext (a sibling feature merged alongside this one) --
  // null here since this test is exercising the statisticalTendencyContext clause only.
  const risksThin = buildRisks(homeForm, awayForm, h2h, market, null, null, null, thinSample);
  assert.ok(risksThin.some(risk => risk.includes('córners/tiros/tarjetas')), `expected a thin-sample risk, got: ${JSON.stringify(risksThin)}`);

  const noContext = buildRisks(homeForm, awayForm, h2h, market, null, null, null, null);
  assert.ok(!noContext.some(risk => risk.includes('córners/tiros/tarjetas')), 'must never flag a risk about data that was never fetched at all');

  const healthySample = { home: { available: true, matchesWithRealStatisticsData: 10 }, away: { available: true, matchesWithRealStatisticsData: 12 } };
  const risksHealthy = buildRisks(homeForm, awayForm, h2h, market, null, null, null, healthySample);
  assert.ok(!risksHealthy.some(risk => risk.includes('córners/tiros/tarjetas')));
});
