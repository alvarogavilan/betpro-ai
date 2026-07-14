const test = require('node:test');
const assert = require('node:assert/strict');
const { joinIntelligenceEvidence } = require('../../src/intelligence/intelligence-evidence-join');
const { buildMatchDossier } = require('../../src/intelligence/match-dossier');

const kickoff = '2026-07-14T11:35:00.000Z';
function fixtureRow(id, homeId, home, awayId, away, homeGoals = null, awayGoals = null, status = 'NS', date = kickoff) {
  return {
    fixture: { id, date, status: { short: status }, venue: { name: 'Ground' } },
    league: { id: 169, name: 'Super League', season: 2026 },
    teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } },
    goals: { home: homeGoals, away: awayGoals }
  };
}
function response(rows) { return { ok: true, status: 200, json: async () => ({ response: rows }) }; }
function env() { return { BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds' }; }
function opportunity(selection, odd) {
  return {
    eventId: 'china-1', homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff,
    status: 'PRE_MATCH', market: 'match_winner', selection,
    modelProbabilityPct: selection === 'away' ? 16 : 65,
    fairOdd: selection === 'away' ? 6.25 : 1.54,
    expectedValue: 5, expectedEdge: 2,
    availableOdds: [
      { bookmaker: 'Book A', decimalOdd: odd + 0.1, quoteTimestamp: '2026-07-14T11:30:00.000Z' },
      { bookmaker: 'Bet365', decimalOdd: odd, quoteTimestamp: '2026-07-14T11:30:00.000Z' }
    ],
    bet365Reference: { bookmaker: 'Bet365', decimalOdd: odd, quoteTimestamp: '2026-07-14T11:30:00.000Z' }
  };
}

// Regression coverage for the first real ready=true response: shared fixture data must never reuse another selection's thesis or Bet365 price.
test('builds separate market evidence and thesis for each selection while caching shared fixture evidence', async () => {
  const fixture = fixtureRow(1523197, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon');
  const recentHome = [1,2,3,4,5].map((id, index) => fixtureRow(id, 100, 'Hangzhou Greentown', 300 + id, `Other ${id}`, 2, index % 2, 'FT', `2026-07-${String(13-index).padStart(2,'0')}T10:00:00.000Z`));
  const recentAway = [11,12,13,14,15].map((id, index) => fixtureRow(id, 200, 'Qingdao Jonoon', 400 + id, `Other ${id}`, 1, index % 2, 'FT', `2026-07-${String(13-index).padStart(2,'0')}T09:00:00.000Z`));
  let dailyCalls = 0;
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) { dailyCalls++; return response([fixture]); }
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '100') return response(recentHome);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '200') return response(recentAway);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([
      fixtureRow(50, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon', 2, 1, 'FT', '2026-05-01T10:00:00.000Z')
    ]);
    throw new Error(`unexpected_${parsed.pathname}_${parsed.search}`);
  };
  const result = await joinIntelligenceEvidence([opportunity('home', 1.42), opportunity('away', 6.25)], env(), fetchImpl);
  assert.equal(result.metrics.joined, 2);
  assert.equal(result.metrics.uniqueFixtures, 1);
  assert.equal(dailyCalls, 3);
  const home = result.opportunities[0];
  const away = result.opportunities[1];
  assert.equal(home.marketAnalysis.selection, 'home');
  assert.equal(home.marketAnalysis.bet365Reference.decimalOdd, 1.42);
  assert.match(home.sportingThesis, /selección home/);
  assert.equal(away.marketAnalysis.selection, 'away');
  assert.equal(away.marketAnalysis.bet365Reference.decimalOdd, 6.25);
  assert.match(away.sportingThesis, /selección away/);
  assert.equal(home.sportingAnalysis.homeForm.matches, 5);
  assert.equal(away.sportingAnalysis.awayForm.matches, 5);
  assert.equal(buildMatchDossier(home).committee.approved, true);
  assert.equal(buildMatchDossier(away).committee.approved, true);
});

test('uses fallback recent-fixture queries and fails closed when no real completed form exists', async () => {
  const fixture = fixtureRow(1523197, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon');
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([fixture]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('team')) return response([]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([]);
    throw new Error(`unexpected_${parsed.pathname}_${parsed.search}`);
  };
  const result = await joinIntelligenceEvidence([opportunity('away', 6.25)], env(), fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  assert.equal(enriched.sportingAnalysis.homeForm.matches, 0);
  assert.equal(enriched.sportingAnalysis.awayForm.matches, 0);
  const dossier = buildMatchDossier(enriched);
  assert.equal(dossier.committee.approved, false);
  assert.ok(dossier.committee.vetoes.includes('historical'));
  assert.ok(dossier.committee.vetoes.includes('sporting'));
});
