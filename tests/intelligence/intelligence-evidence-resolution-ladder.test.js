const test = require('node:test');
const assert = require('node:assert/strict');
const { joinIntelligenceEvidence, resolveFixture } = require('../../src/intelligence/intelligence-evidence-join');

const kickoff = '2026-07-14T11:35:00.000Z';
const env = { BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds' };

function response(rows, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => ({ response: rows }) };
}
function fixture(id, homeId, home, awayId, away, date = kickoff, status = 'NS', homeGoals = null, awayGoals = null) {
  return { fixture: { id, date, status: { short: status }, venue: { name: 'Yellow Dragon' }, referee: null }, league: { id: 169, name: 'Super League', season: 2026 }, teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } }, goals: { home: homeGoals, away: awayGoals } };
}
function opportunity(overrides = {}) {
  return {
    eventId: '8f7c3eac91842d39f23f4d070864c016', homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff,
    status: 'PRE_MATCH', market: 'match_winner', selection: 'home', modelProbabilityPct: 55,
    fairOdd: 1.82, expectedValue: 8, expectedEdge: 4,
    availableOdds: [
      { bookmaker: 'Book A', decimalOdd: 2, quoteTimestamp: '2026-07-14T11:30:00.000Z' },
      { bookmaker: 'Book B', decimalOdd: 1.96, quoteTimestamp: '2026-07-14T11:30:00.000Z' },
      { bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T11:30:00.000Z' }
    ],
    bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.98, quoteTimestamp: '2026-07-14T11:30:00.000Z' },
    consensusTrace: { model: 'market-consensus-v1' },
    ...overrides
  };
}

function ladderFetch() {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/teams')) {
      const search = parsed.searchParams.get('search').toLowerCase();
      if (search.includes('zhejiang') || search.includes('hangzhou')) return response([{ team: { id: 100, name: 'Hangzhou Greentown' } }]);
      if (search.includes('qingdao')) return response([{ team: { id: 200, name: 'Qingdao Jonoon' } }]);
      return response([]);
    }
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([
      fixture(901, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon', '2025-08-01T11:35:00.000Z', 'FT', 2, 1)
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('from')) {
      return response([fixture(1523197, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon')]);
    }
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '100' && parsed.searchParams.get('last')) return response([
      fixture(801, 100, 'Hangzhou Greentown', 300, 'Other', '2026-07-01T11:35:00.000Z', 'FT', 2, 0)
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '200' && parsed.searchParams.get('last')) return response([
      fixture(802, 400, 'Other', 200, 'Qingdao Jonoon', '2026-07-02T11:35:00.000Z', 'FT', 1, 1)
    ]);
    throw new Error(`unexpected_${parsed.pathname}_${parsed.search}`);
  };
  return { calls, fetchImpl };
}

test('resolves the real Zhejiang fixture through team-window fallback when date listings omit it', async () => {
  const mock = ladderFetch();
  const result = await joinIntelligenceEvidence([opportunity()], env, mock.fetchImpl);
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.failed, 0);
  assert.equal(result.opportunities[0].historicalContext.fixtureId, 1523197);
  assert.equal(result.opportunities[0].intelligenceEvidence.resolution.method, 'team_window');
  assert.equal(result.opportunities[0].sportingAnalysis.homeForm.wins, 1);
  assert.equal(result.opportunities[0].marketAnalysis.bet365Reference.bookmaker, 'Bet365');
  assert.ok(mock.calls.some(url => new URL(url).pathname.endsWith('/teams')));
  assert.ok(mock.calls.some(url => new URL(url).searchParams.has('from')));
});

test('team-window fallback still rejects reversed home and away orientation', async () => {
  const mock = ladderFetch();
  await assert.rejects(
    resolveFixture(opportunity({ homeTeam: 'Qingdao Hainiu FC', awayTeam: 'Zhejiang' }), env, mock.fetchImpl),
    error => error.message === 'api_football_fixture_match_not_found'
  );
});

test('retries one transient API-Football 429 and continues through the resolution ladder', async () => {
  const mock = ladderFetch();
  let firstDateCall = true;
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date') && firstDateCall) {
      firstDateCall = false;
      return response([], 429);
    }
    return mock.fetchImpl(url);
  };
  const result = await resolveFixture(opportunity(), env, fetchImpl);
  assert.equal(result.fixture.fixture.id, 1523197);
  assert.equal(result.resolution.method, 'team_window');
  assert.equal(firstDateCall, false);
});
