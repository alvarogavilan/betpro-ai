const test = require('node:test');
const assert = require('node:assert/strict');
const { joinIntelligenceEvidence, compatibleTeam, matchingFixture } = require('../../src/intelligence/intelligence-evidence-join');
const { buildMatchDossier } = require('../../src/intelligence/match-dossier');

const kickoff = '2026-07-14T20:00:00.000Z';

function fixtureRow(id, homeId, home, awayId, away, homeGoals = null, awayGoals = null, status = 'NS', date = kickoff) {
  return {
    fixture: { id, date, status: { short: status }, venue: { name: 'Test Ground' }, referee: 'Referee Name' },
    league: { id: 10, name: 'Test League', season: 2026 },
    teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } },
    goals: { home: homeGoals, away: awayGoals }
  };
}

function response(rows) {
  return { ok: true, status: 200, json: async () => ({ response: rows }) };
}

function realOpportunity(overrides = {}) {
  return {
    eventId: 'odds-event-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', kickoff,
    status: 'PRE_MATCH', market: 'match_winner', selection: 'home', modelProbabilityPct: 55,
    fairOdd: 1.82, expectedValue: 10, expectedEdge: 5,
    availableOdds: [
      { bookmaker: 'Book A', decimalOdd: 2, quoteTimestamp: '2026-07-14T19:55:00.000Z' },
      { bookmaker: 'Book B', decimalOdd: 1.95, quoteTimestamp: '2026-07-14T19:55:00.000Z' },
      { bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T19:55:00.000Z' }
    ],
    bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T19:55:00.000Z' },
    consensusTrace: { model: 'market-consensus-v1' },
    ...overrides
  };
}

function apiEnv() {
  return { BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds' };
}

function evidenceFetch(dateResolver = () => [fixtureRow(100, 1, 'Real Betis', 2, 'Sevilla')]) {
  return async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response(dateResolver(parsed.searchParams.get('date')));
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return response([
      fixtureRow(1, 1, 'Real Betis', 3, 'Team A', 2, 0, 'FT'),
      fixtureRow(2, 4, 'Team B', 1, 'Real Betis', 1, 1, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return response([
      fixtureRow(3, 2, 'Sevilla', 5, 'Team C', 0, 1, 'FT'),
      fixtureRow(4, 6, 'Team D', 2, 'Sevilla', 2, 2, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([
      fixtureRow(5, 1, 'Real Betis', 2, 'Sevilla', 2, 1, 'FT'),
      fixtureRow(6, 2, 'Sevilla', 1, 'Real Betis', 1, 1, 'FT')
    ]);
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
}

test('joins API-Football historical and sporting evidence without weakening committee vetoes', async () => {
  const calls = [];
  const baseFetch = evidenceFetch();
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), async (url, options) => {
    calls.push(url);
    return baseFetch(url, options);
  });
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.failed, 0);
  assert.equal(calls.length, 6);
  const enriched = result.opportunities[0];
  assert.equal(enriched.historicalContext.source, 'api-football');
  assert.equal(enriched.sportingAnalysis.homeForm.wins, 1);
  assert.equal(enriched.marketAnalysis.bet365Reference.bookmaker, 'Bet365');
  assert.ok(enriched.sportingThesis.length >= 40);
  assert.ok(enriched.risks.length > 0);
  const dossier = buildMatchDossier(enriched);
  assert.equal(dossier.evidenceJoin.joined, true);
  assert.equal(dossier.committee.approved, true);
  assert.deepEqual(dossier.committee.missingEvidence, []);
  assert.deepEqual(dossier.committee.vetoes, []);
});

test('finds the exact fixture on an adjacent API-Football UTC date without widening kickoff tolerance', async () => {
  const requestedDates = [];
  const fetchImpl = evidenceFetch(date => {
    requestedDates.push(date);
    return date === '2026-07-15' ? [fixtureRow(300, 1, 'Real Betis', 2, 'Sevilla')] : [];
  });
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), fetchImpl);
  assert.deepEqual(requestedDates.sort(), ['2026-07-13', '2026-07-14', '2026-07-15']);
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.opportunities[0].historicalContext.fixtureId, 300);
});

test('fails closed when API-Football cannot identify the exact fixture', async () => {
  const result = await joinIntelligenceEvidence([{
    eventId: 'missing', homeTeam: 'A', awayTeam: 'B', kickoff, market: 'match_winner', selection: 'home'
  }], apiEnv(), async () => response([]));
  assert.equal(result.metrics.joined, 0);
  assert.equal(result.metrics.failed, 1);
  assert.equal(result.opportunities[0].historicalContext, undefined);
  assert.equal(result.opportunities[0].intelligenceEvidence.joined, false);
  const dossier = buildMatchDossier(result.opportunities[0]);
  assert.equal(dossier.committee.approved, false);
  assert.ok(dossier.committee.missingEvidence.includes('historical'));
});

test('matches conservative organization and location aliases with exact orientation and kickoff', () => {
  assert.equal(compatibleTeam('Besiktas', 'Besiktas Istanbul'), true);
  assert.equal(compatibleTeam('Malzenice', 'OFK Dynamo Malzenice'), true);
  assert.equal(compatibleTeam('Manchester City', 'Leicester City'), false);
  const rows = [fixtureRow(200, 11, 'Besiktas Istanbul', 12, 'OFK Dynamo Malzenice')];
  const matched = matchingFixture(rows, { homeTeam: 'Besiktas', awayTeam: 'Malzenice', kickoff });
  assert.equal(matched.fixture.id, 200);
  assert.equal(matchingFixture(rows, { homeTeam: 'Malzenice', awayTeam: 'Besiktas', kickoff }), null);
});

test('matches verified historical Chinese club names without relaxing fixture identity', () => {
  const chinaKickoff = '2026-07-14T11:35:00.000Z';
  assert.equal(compatibleTeam('Zhejiang', 'Hangzhou Greentown'), true);
  assert.equal(compatibleTeam('Qingdao Hainiu FC', 'Qingdao Jonoon'), true);
  const rows = [fixtureRow(1523197, 1, 'Hangzhou Greentown', 2, 'Qingdao Jonoon', null, null, 'NS', chinaKickoff)];
  const matched = matchingFixture(rows, { homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff: chinaKickoff });
  assert.equal(matched.fixture.id, 1523197);
  assert.equal(matchingFixture(rows, { homeTeam: 'Qingdao Hainiu FC', awayTeam: 'Zhejiang', kickoff: chinaKickoff }), null);
  assert.equal(matchingFixture(rows, { homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff: '2026-07-14T12:00:00.000Z' }), null);
});

test('reuses one failed three-date fixture lookup for multiple market selections of the same event', async () => {
  let calls = 0;
  const opportunities = ['home', 'draw', 'away'].map(selection => ({
    eventId: 'same-event', homeTeam: 'Unknown Home', awayTeam: 'Unknown Away', kickoff, market: 'match_winner', selection
  }));
  const result = await joinIntelligenceEvidence(opportunities, apiEnv(), async () => { calls++; return response([]); });
  assert.equal(calls, 3);
  assert.equal(result.metrics.failed, 3);
  assert.equal(result.metrics.uniqueFixtures, 1);
});
