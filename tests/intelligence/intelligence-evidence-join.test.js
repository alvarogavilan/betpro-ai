const test = require('node:test');
const assert = require('node:assert/strict');
const { joinIntelligenceEvidence, compatibleTeam, matchingFixture, DEFAULT_API_BASE } = require('../../src/intelligence/intelligence-evidence-join');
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
function response(rows) { return { ok: true, status: 200, json: async () => ({ response: rows }) }; }
function errorResponse(status) { return { ok: false, status, json: async () => ({ response: [] }) }; }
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
function apiEnv() { return { BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds' }; }
function evidenceFetch(dateResolver = () => [fixtureRow(100, 1, 'Real Betis', 2, 'Sevilla')]) {
  return async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response(dateResolver(parsed.searchParams.get('date')));
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return response([
      fixtureRow(1, 1, 'Real Betis', 3, 'Team A', 2, 0, 'FT'), fixtureRow(2, 4, 'Team B', 1, 'Real Betis', 1, 1, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return response([
      fixtureRow(3, 2, 'Sevilla', 5, 'Team C', 0, 1, 'FT'), fixtureRow(4, 6, 'Team D', 2, 'Sevilla', 2, 2, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([
      fixtureRow(5, 1, 'Real Betis', 2, 'Sevilla', 2, 1, 'FT'), fixtureRow(6, 2, 'Sevilla', 1, 'Real Betis', 1, 1, 'FT')
    ]);
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
}

test('joins API-Football historical and sporting evidence without weakening committee vetoes', async () => {
  const calls = [], baseFetch = evidenceFetch();
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), async (url, options) => { calls.push(url); return baseFetch(url, options); });
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.failed, 0);
  // 6 pre-existing calls (3 date-window days + home/away recent + h2h) plus 2 OBJETIVO-2
  // season-level calls (one per team) plus 2 more real calls for confirmed absences
  // (/injuries?fixture=) and standings (/standings?league=&season=) -- both fail closed against
  // this mock's unmatched-URL branch, proving they're attempted but never crash the join.
  assert.equal(calls.length, 10);
  assert.ok(calls.some(url => new URL(url).searchParams.get('season') === '2026' && new URL(url).searchParams.get('status') === 'FT'));
  const enriched = result.opportunities[0];
  assert.equal(enriched.historicalContext.source, 'api-football');
  assert.equal(enriched.sportingAnalysis.homeForm.wins, 1);
  // The mock's season-scoped response returns the exact same fixtures already counted in the
  // recent-form fetch, so the season band must dedupe to the same real total, never double-count.
  assert.equal(enriched.sportingAnalysis.homeForm.bands.season.matches, enriched.sportingAnalysis.homeForm.bands.last20.matches);
  assert.equal(enriched.marketAnalysis.bet365Reference.bookmaker, 'Bet365');
  assert.equal(enriched.intelligenceEvidence.resolution.method, 'date_window');
  assert.ok(enriched.sportingThesis.length >= 40);
  assert.ok(enriched.risks.length > 0);
  const dossier = buildMatchDossier(enriched);
  assert.equal(dossier.evidenceJoin.joined, true);
  assert.equal(dossier.committee.approved, true);
  assert.deepEqual(dossier.committee.missingEvidence, []);
  assert.deepEqual(dossier.committee.vetoes, []);
});

// 2026-08-14 CEO diagnostic directive: after enrichWithBet365's own bottleneck was fixed, a
// killed production run's last stage boundary was still enrichWithBet365 with nothing later ever
// completing -- meaning the remaining wall-clock time went somewhere after Bet365 join, and this
// per-candidate real-evidence loop is the next serialized external-I/O stage in the pipeline.
test('reports real per-opportunity progress via onSubStage, without changing the joined result', async () => {
  const events = [];
  const onSubStage = async (name, detail) => { events.push({ name, detail }); };
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), evidenceFetch(), onSubStage);
  assert.equal(result.metrics.joined, 1);
  assert.equal(events[0].name, 'intelligenceEvidenceStarting');
  assert.equal(events[0].detail.opportunities, 1);
  assert.equal(events[1].name, 'intelligenceEvidenceProgress');
  assert.equal(events[1].detail.index, 1);
  assert.equal(events[1].detail.total, 1);
  assert.equal(events[1].detail.ok, true);
  assert.equal(events[1].detail.cacheHit, false);
  assert.equal(events[events.length - 1].name, 'intelligenceEvidenceCompleted');
  assert.equal(events[events.length - 1].detail.joined, 1);
});

test('reports cacheHit=true and ok=false via onSubStage for a deduplicated fixture whose lookup failed', async () => {
  const events = [];
  const onSubStage = async (name, detail) => { events.push({ name, detail }); };
  const failingFetch = async () => { throw new Error('provider_unavailable'); };
  const opportunities = [realOpportunity({ eventId: 'evt-a' }), realOpportunity({ eventId: 'evt-b' })];
  await joinIntelligenceEvidence(opportunities, apiEnv(), failingFetch, onSubStage);
  const progress = events.filter(e => e.name === 'intelligenceEvidenceProgress');
  assert.equal(progress.length, 2);
  assert.equal(progress[0].detail.cacheHit, false);
  assert.equal(progress[0].detail.ok, false);
  assert.equal(progress[1].detail.cacheHit, true, 'the second opportunity shares the same fixture key, so it reuses the first lookup instead of retrying');
});

// 2026-08-14 CEO architecture directive: expensive sporting evidence must be progressive and
// governed -- never capped by a global top-K, but deduplicated, cached, and coalesced so the
// same real fixture/team data is never fetched more than necessary. These prove the new metrics
// and the cross-fixture team-ID single-flight are real, not just returned as zero/placeholder.
test('reports requestedEvidenceCalls, uniqueEvidenceCalls, and callsPerFixture for a real single-fixture join', async () => {
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), evidenceFetch());
  assert.equal(result.metrics.requestedEvidenceCalls, 1);
  assert.equal(result.metrics.callsPerFixture.length, 1);
  assert.ok(result.metrics.callsPerFixture[0].calls > 0, 'the one real fixture must report a real positive number of network calls it took to resolve');
  assert.equal(result.metrics.uniqueEvidenceCalls, result.metrics.callsPerFixture[0].calls);
  assert.equal(result.metrics.coalescedCalls, 0, 'a single fixture with no shared team has nothing to coalesce');
});

test('a KV-cache-hit fixture makes zero real evidence calls and is excluded from callsPerFixture', async () => {
  const store = new Map();
  const env = { ...apiEnv(), LIVE_KV: { async get(key) { return store.get(key) ?? null; }, async put(key, value) { store.set(key, value); } } };
  await joinIntelligenceEvidence([realOpportunity()], env, evidenceFetch());
  let calls = 0;
  const countingFetch = async (...args) => { calls += 1; return evidenceFetch()(...args); };
  const second = await joinIntelligenceEvidence([realOpportunity()], env, countingFetch);
  assert.equal(calls, 0, 'a real KV cache hit must never make a real network call');
  assert.equal(second.metrics.cacheHits, 1);
  assert.equal(second.metrics.callsPerFixture.length, 0, 'a KV-cache-hit fixture makes zero real calls, so it never appears in callsPerFixture');
  assert.equal(second.metrics.uniqueEvidenceCalls, 0);
});

test('coalesces repeated real team-ID resolution across distinct fixtures sharing a team in the same cycle, without reducing which fixtures are attempted', async () => {
  const teamSearchCalls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([]);
    if (parsed.pathname.endsWith('/teams')) { teamSearchCalls.push(parsed.searchParams.get('search')); return response([]); }
    if (parsed.pathname.endsWith('/fixtures')) return response([]);
    return response([]);
  };
  const opportunities = [
    realOpportunity({ eventId: 'evt-a', homeTeam: 'Real Betis', awayTeam: 'Sevilla' }),
    realOpportunity({ eventId: 'evt-b', homeTeam: 'Real Betis', awayTeam: 'Valencia' })
  ];
  const result = await joinIntelligenceEvidence(opportunities, apiEnv(), fetchImpl);
  assert.equal(result.metrics.requestedEvidenceCalls, 2, 'both fixtures must still be genuinely attempted -- coalescing never reduces which fixtures get evidence');
  assert.equal(result.metrics.uniqueFixtures, 2);
  assert.equal(result.metrics.coalescedCalls, 1, 'the second fixture\'s home team (Real Betis) is already cached from the first fixture, so its own real team search is skipped exactly once');
});

test('finds the exact fixture on an adjacent API-Football UTC date without widening kickoff tolerance', async () => {
  const requestedDates = [];
  const fetchImpl = evidenceFetch(date => { requestedDates.push(date); return date === '2026-07-15' ? [fixtureRow(300, 1, 'Real Betis', 2, 'Sevilla')] : []; });
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), fetchImpl);
  assert.deepEqual(requestedDates.sort(), ['2026-07-13', '2026-07-14', '2026-07-15']);
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.opportunities[0].historicalContext.fixtureId, 300);
});

test('continues when one daily API-Football request fails but another date contains the exact fixture', async () => {
  const baseFetch = evidenceFetch(date => date === '2026-07-15' ? [fixtureRow(301, 1, 'Real Betis', 2, 'Sevilla')] : []);
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), async (url, options) => {
    const parsed = new URL(url);
    if (parsed.searchParams.get('date') === '2026-07-13') return errorResponse(429);
    return baseFetch(url, options);
  });
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.opportunities[0].historicalContext.fixtureId, 301);
});

test('resolves Zhejiang vs Qingdao by team IDs when daily fixture listings omit the match', async () => {
  const chinaKickoff = '2026-07-14T11:35:00.000Z';
  const exactFixture = fixtureRow(1523197, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon', null, null, 'NS', chinaKickoff);
  const opportunity = realOpportunity({ homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff: chinaKickoff });
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/teams')) {
      const search = parsed.searchParams.get('search').toLowerCase();
      if (search.includes('zhejiang') || search.includes('hangzhou')) return response([{ team: { id: 100, name: 'Hangzhou Greentown' } }]);
      if (search.includes('qingdao')) return response([{ team: { id: 200, name: 'Qingdao Jonoon' } }]);
      return response([]);
    }
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('from')) return response([exactFixture]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '100') return response([
      fixtureRow(10, 100, 'Hangzhou Greentown', 300, 'Other', 2, 0, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '200') return response([
      fixtureRow(11, 200, 'Qingdao Jonoon', 301, 'Other', 1, 1, 'FT')
    ]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([
      fixtureRow(12, 100, 'Hangzhou Greentown', 200, 'Qingdao Jonoon', 2, 1, 'FT')
    ]);
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
  const result = await joinIntelligenceEvidence([opportunity], apiEnv(), fetchImpl);
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.failed, 0);
  assert.equal(result.opportunities[0].historicalContext.fixtureId, 1523197);
  assert.equal(result.opportunities[0].intelligenceEvidence.resolution.method, 'team_window');
  assert.ok(calls.some(url => new URL(url).pathname.endsWith('/teams')));
  assert.ok(calls.some(url => new URL(url).searchParams.has('from')));
});

test('fails closed when API-Football cannot identify the exact fixture', async () => {
  const result = await joinIntelligenceEvidence([{ eventId: 'missing', homeTeam: 'Alpha', awayTeam: 'Beta', kickoff, market: 'match_winner', selection: 'home' }], apiEnv(), async () => response([]));
  assert.equal(result.metrics.joined, 0);
  assert.equal(result.metrics.failed, 1);
  assert.equal(result.opportunities[0].historicalContext, undefined);
  assert.equal(result.opportunities[0].intelligenceEvidence.joined, false);
  assert.ok(result.opportunities[0].intelligenceEvidence.diagnostics.resolutionMethodsTried.includes('team_window'));
  const dossier = buildMatchDossier(result.opportunities[0]);
  assert.equal(dossier.committee.approved, false);
  assert.ok(dossier.committee.missingEvidence.includes('historical'));
});

test('matches conservative aliases with exact orientation and kickoff', () => {
  assert.equal(compatibleTeam('Besiktas', 'Besiktas Istanbul'), true);
  assert.equal(compatibleTeam('Malzenice', 'OFK Dynamo Malzenice'), true);
  assert.equal(compatibleTeam('Manchester City', 'Leicester City'), false);
  const rows = [fixtureRow(200, 11, 'Besiktas Istanbul', 12, 'OFK Dynamo Malzenice')];
  assert.equal(matchingFixture(rows, { homeTeam: 'Besiktas', awayTeam: 'Malzenice', kickoff }).fixture.id, 200);
  assert.equal(matchingFixture(rows, { homeTeam: 'Malzenice', awayTeam: 'Besiktas', kickoff }), null);
});

test('matches verified historical Chinese club names without relaxing fixture identity', () => {
  const chinaKickoff = '2026-07-14T11:35:00.000Z';
  assert.equal(compatibleTeam('Zhejiang', 'Hangzhou Greentown'), true);
  assert.equal(compatibleTeam('Qingdao Hainiu FC', 'Qingdao Jonoon'), true);
  const rows = [fixtureRow(1523197, 1, 'Hangzhou Greentown', 2, 'Qingdao Jonoon', null, null, 'NS', chinaKickoff)];
  assert.equal(matchingFixture(rows, { homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff: chinaKickoff }).fixture.id, 1523197);
  assert.equal(matchingFixture(rows, { homeTeam: 'Qingdao Hainiu FC', awayTeam: 'Zhejiang', kickoff: chinaKickoff }), null);
  assert.equal(matchingFixture(rows, { homeTeam: 'Zhejiang', awayTeam: 'Qingdao Hainiu FC', kickoff: '2026-07-14T12:00:00.000Z' }), null);
});

test('joins evidence with only the API-Football key configured, matching production wrangler.toml which never sets BETPRO_API_FOOTBALL_URL', async () => {
  const calls = [], baseFetch = evidenceFetch();
  const env = { BETPRO_API_FOOTBALL_KEY: 'secret' };
  const result = await joinIntelligenceEvidence([realOpportunity()], env, async (url, options) => { calls.push(url); return baseFetch(url, options); });
  assert.equal(result.metrics.requested, true);
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.failed, 0);
  assert.equal(result.opportunities[0].historicalContext.source, 'api-football');
  assert.ok(calls.every(url => new URL(url).origin === new URL(DEFAULT_API_BASE).origin));
});

test('reuses one complete failed resolution ladder for multiple selections of the same event', async () => {
  let calls = 0;
  const opportunities = ['home', 'draw', 'away'].map(selection => ({ eventId: 'same-event', homeTeam: 'Unknown Home', awayTeam: 'Unknown Away', kickoff, market: 'match_winner', selection }));
  const result = await joinIntelligenceEvidence(opportunities, apiEnv(), async () => { calls++; return response([]); });
  assert.equal(calls, 5);
  assert.equal(result.metrics.failed, 3);
  assert.equal(result.metrics.uniqueFixtures, 1);
});

// OBJETIVO 3 (2026-08-03): rest days since each team's last real completed match must reach
// the human-reviewed thesis/risks text end-to-end, computed only from fixture dates already
// fetched for the recent-form window -- a real, verifiable calendar signal, never fabricated.
test('a materially uneven real rest gap between the two teams is disclosed in the thesis and flagged as a risk', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([fixtureRow(100, 1, 'Real Betis', 2, 'Sevilla')]);
    // Real Betis (team 1) last played only 2 days before kickoff; Sevilla (team 2) last played 9 days before -- a genuine 7-day gap.
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return response([
      fixtureRow(1, 1, 'Real Betis', 3, 'Team A', 2, 0, 'FT', '2026-07-12T20:00:00.000Z')
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return response([
      fixtureRow(3, 2, 'Sevilla', 5, 'Team C', 0, 1, 'FT', '2026-07-05T20:00:00.000Z')
    ]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([]);
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  assert.equal(enriched.historicalContext.restContext.homeRestDays, 2);
  assert.equal(enriched.historicalContext.restContext.awayRestDays, 9);
  assert.match(enriched.sportingThesis, /2 días de descanso.*9/);
  assert.ok(enriched.risks.some(risk => risk.includes('días de descanso') && risk.includes('local')));
});

// "Bajas confirmadas" + "motivación" (2026-08-03): real API-Football /injuries and /standings
// data must reach the human-reviewed thesis end-to-end, never fabricated when unavailable.
test('real confirmed absences and standings context reach the professional thesis end-to-end', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([fixtureRow(100, 1, 'Real Betis', 2, 'Sevilla')]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return response([fixtureRow(1, 1, 'Real Betis', 3, 'Team A', 2, 0, 'FT')]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return response([fixtureRow(3, 2, 'Sevilla', 5, 'Team C', 0, 1, 'FT')]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return response([]);
    if (parsed.pathname.endsWith('/injuries')) return response([
      { player: { name: 'Delantero Local', type: 'Missing Fixture', reason: 'Injury' }, team: { id: 1 } }
    ]);
    if (parsed.pathname.endsWith('/standings')) return { ok: true, status: 200, json: async () => ({ response: [{ league: { standings: [[
      { rank: 3, team: { id: 1 }, points: 55, description: 'Promotion - Champions League (Group Stage)' },
      { rank: 15, team: { id: 2 }, points: 30, description: null }
    ]] } }] }) };
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  assert.equal(enriched.historicalContext.confirmedAbsences.verified, true);
  assert.equal(enriched.historicalContext.confirmedAbsences.homeAbsences[0].name, 'Delantero Local');
  assert.equal(enriched.historicalContext.standingsContext.homeStanding.rank, 3);
  assert.match(enriched.sportingThesis, /Bajas confirmadas por API-Football.*Delantero Local \(Injury\)/);
  assert.match(enriched.sportingThesis, /el local ocupa la posición 3 con 55 puntos \(Promotion - Champions League \(Group Stage\)\)/);
  assert.match(enriched.sportingThesis, /el visitante ocupa la posición 15 con 30 puntos/);
});

function fakeKv() {
  const store = new Map();
  return {
    store,
    async get(key, options) { const raw = store.get(key); if (raw === undefined) return null; return options?.type === 'json' ? JSON.parse(raw) : raw; },
    async put(key, value) { store.set(key, value); }
  };
}

// PRIORITY 2 (2026-08-03, "reutilizar cache ... entre invocaciones"): a fresh
// joinIntelligenceEvidence() call (a new scan/cron tick, its own empty in-memory Map) must reuse
// evidence a PREVIOUS call already stored in KV for the exact same fixture, instead of re-running
// the whole fixtures/h2h/season/injuries/standings fan-out.
test('a second joinIntelligenceEvidence call reuses KV-cached shared evidence instead of re-fetching', async () => {
  const kv = fakeKv();
  const calls = [], baseFetch = evidenceFetch();
  const env = { ...apiEnv(), LIVE_KV: kv };
  const fetchImpl = async (url, options) => { calls.push(url); return baseFetch(url, options); };
  const first = await joinIntelligenceEvidence([realOpportunity()], env, fetchImpl);
  assert.equal(first.metrics.joined, 1);
  assert.equal(first.metrics.cacheMisses, 1);
  assert.equal(first.metrics.cacheHits, 0);
  assert.ok(kv.store.size > 0, 'a successful fetch must populate the KV cache');
  const callsAfterFirst = calls.length;
  const second = await joinIntelligenceEvidence([realOpportunity()], env, fetchImpl);
  assert.equal(second.metrics.joined, 1);
  assert.equal(second.metrics.cacheHits, 1, 'the second, separate call must reuse the KV entry the first call wrote');
  assert.equal(second.metrics.cacheMisses, 0);
  assert.equal(calls.length, callsAfterFirst, 'a KV hit must skip every real provider fetch for that fixture');
  assert.equal(second.opportunities[0].historicalContext.fixtureId, first.opportunities[0].historicalContext.fixtureId);
});

test('joinIntelligenceEvidence works exactly as before when env has no LIVE_KV (test/legacy callers)', async () => {
  const baseFetch = evidenceFetch();
  const result = await joinIntelligenceEvidence([realOpportunity()], apiEnv(), async (url, options) => baseFetch(url, options));
  assert.equal(result.metrics.joined, 1);
  assert.equal(result.metrics.cacheHits, 0);
  assert.equal(result.metrics.cacheMisses, 1);
});