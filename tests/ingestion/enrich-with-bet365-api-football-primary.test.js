const test = require('node:test');
const assert = require('node:assert/strict');
const { enrichWithBet365, hasValidBet365Reference } = require('../../src/ingestion/feed-pipeline');

// Kickoff and quote timestamps are computed relative to the real clock (not a fixed future
// date) because enrichWithBet365 -> fetchApiFootballBet365Reference's freshness gate compares
// the mocked Bet365 quote's timestamp against the real Date.now() -- a fixed year-2099 fixture
// would always read as "in the future relative to now", making age negative and failing the
// age >= 0 freshness check regardless of how fresh the mock intends to be.
const KICKOFF = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => payload };
}
function fixturesPayload({ id = 777, home = 'Real Betis', away = 'Sevilla', date = KICKOFF } = {}) {
  return { response: [{ fixture: { id, date }, league: { name: 'Test League' }, teams: { home: { name: home }, away: { name: away } } }] };
}
function bet365OddsPayload({ id = 777, home = 'Real Betis', away = 'Sevilla', date = KICKOFF, update } = {}) {
  const freshUpdate = update || new Date(Date.now() - 2 * 60 * 1000).toISOString();
  return { response: [{ fixture: { id, date }, league: { name: 'Test League' }, teams: { home: { name: home }, away: { name: away } }, update: freshUpdate, bookmakers: [{ id: 8, name: 'Bet365', bets: [{ id: 1, name: 'Match Winner', values: [{ value: 'Home', odd: '2.10' }, { value: 'Draw', odd: '3.20' }, { value: 'Away', odd: '3.40' }] }] }] }] };
}
function opportunity({ eventId, homeTeam, awayTeam, selection, odd, kickoff = KICKOFF }) {
  return {
    opportunityId: `blocked-${eventId}-${selection}`,
    eventId, homeTeam, awayTeam, kickoff,
    market: 'match_winner', selection, odd, entryOdd: odd, currentOdd: odd,
    bookmaker: 'Pinnacle', provider: 'Pinnacle',
    quoteTimestamp: new Date(Date.now() - 60_000).toISOString(),
    radarState: 'BLOCKED', ruleStatus: 'BLOCKED',
    blockedReasons: ['INSUFFICIENT_BOOKMAKERS'], reasonCodes: ['INSUFFICIENT_BOOKMAKERS']
  };
}
// enrichWithBet365 now skips the expensive/rate-limited external Bet365 lookup for an event
// whose market can't reach MIN_VALID_BOOKMAKERS=3 even with a fresh Bet365 quote added (real
// production evidence: a killed run spent ~179 of ~221s inside this stage attempting candidates
// with no real chance of completing). These tests exercise the JOIN mechanism itself, so each
// candidate event needs two OTHER bookmakers already carrying the complete match_winner
// selection set -- otherwise the pre-filter (correctly) never lets the join be attempted.
function completeOtherBookmakerQuotes({ eventId, homeTeam, awayTeam, bookmaker, kickoff = KICKOFF }) {
  return ['home', 'draw', 'away'].map(selection => ({
    opportunityId: `depth-${eventId}-${bookmaker}-${selection}`,
    eventId, homeTeam, awayTeam, kickoff,
    market: 'match_winner', selection, odd: 2, entryOdd: 2, currentOdd: 2,
    bookmaker, provider: bookmaker,
    quoteTimestamp: new Date(Date.now() - 60_000).toISOString(),
    radarState: 'BLOCKED', ruleStatus: 'BLOCKED',
    blockedReasons: ['INSUFFICIENT_BOOKMAKERS'], reasonCodes: ['INSUFFICIENT_BOOKMAKERS']
  }));
}
function withBet365DecisivePotential(eventId, homeTeam, awayTeam, kickoff = KICKOFF) {
  return [
    ...completeOtherBookmakerQuotes({ eventId, homeTeam, awayTeam, bookmaker: 'Marathonbet', kickoff }),
    ...completeOtherBookmakerQuotes({ eventId, homeTeam, awayTeam, bookmaker: 'Unibet', kickoff })
  ];
}

function apiFootballFetch(calls, { hasBet365 = true } = {}) {
  return async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/fixtures') return response(fixturesPayload());
    if (parsed.pathname === '/odds') return hasBet365 ? response(bet365OddsPayload()) : response({ response: [] });
    throw new Error(`unexpected_api_football_call:${url}`);
  };
}

// Real production evidence (2026-08-12, paid-provider capability audit): API-Football's Ultra
// plan carries genuine Bet365 quotes while the-odds-api.com's own eu/uk feed never does, so
// Bet365 must be tried against API-Football first, and odds-api.io must never be a requirement.
test('API-Football (paid) resolves Bet365 without ever calling odds-api.io', async () => {
  const accepted = [opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 }), ...withBet365DecisivePotential('evt-1', 'Real Betis', 'Sevilla')];
  const calls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'api.odds-api.io') throw new Error('odds-api.io must never be called when API-Football already covers Bet365');
    return apiFootballFetch(calls)(url);
  };
  // The 2026-09-10 historical-model preselection stage also calls /fixtures for this event's
  // recent-form scoring, ahead of the targeted Bet365 lookup this test actually cares about --
  // see the identical note on the batching test below. Scope the call-shape assertion to what
  // happens from the targeted lookup onward so it isn't thrown off by that separate call site.
  let targetedLookupStartIndex = 0;
  const onSubStage = async (name) => { if (name === 'apiFootballBet365LookupStarting') targetedLookupStartIndex = calls.length; };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test', BETPRO_ODDS_API_IO_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl, onSubStage });
  assert.equal(result.metrics.joined, 7);
  assert.equal(result.metrics.unmatched, 0);
  assert.equal(result.accepted.every(hasValidBet365Reference), true);
  assert.equal(result.metrics.diagnostics.primary, 'api-football-ultra');
  assert.deepEqual(calls.slice(targetedLookupStartIndex), ['/fixtures', '/odds']);
});

test('Bet365 is still resolved via API-Football when odds-api.io has no key configured at all', async () => {
  const accepted = [opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 }), ...withBet365DecisivePotential('evt-1', 'Real Betis', 'Sevilla')];
  const calls = [];
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: apiFootballFetch(calls) });
  assert.equal(result.metrics.joined, 7);
  assert.equal(result.accepted.every(hasValidBet365Reference), true);
  assert.equal(result.metrics.diagnostics.fallback, 'not_needed');
});

// The odds-api.io fallback now applies the same decisive-potential gate as the API-Football
// primary path (2026-08-14 CEO diagnostic directive, real killed run 31824685360) -- recovery is
// only worth attempting for a fixture that could still realistically reach MIN_VALID_BOOKMAKERS,
// so this fixture needs the same real other-bookmaker depth as the primary-path tests above.
test('falls back to odds-api.io only for candidates API-Football could not cover, never blocking on its absence', async () => {
  const accepted = [opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 }), ...withBet365DecisivePotential('evt-1', 'Real Betis', 'Sevilla')];
  const oddsApiIoCalls = [];
  // odds-api.io's real contract is /v3/events (returns a bare array of catalog events) followed
  // by one /v3/odds?eventId=...&bookmakers=Bet365 request per candidate (bookmakers keyed object,
  // not a flat odds array) -- mirrors src/ingestion/odds-api-io-bet365-adapter.js exactly so this
  // test exercises the real response shape instead of an invented one.
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'api.odds-api.io') {
      oddsApiIoCalls.push(parsed.pathname);
      if (parsed.pathname === '/v3/events') return response([{ id: 'evt-1', date: KICKOFF, home: 'Real Betis', away: 'Sevilla', league: { name: 'Test League' } }]);
      if (parsed.pathname === '/v3/odds') {
        const fresh = new Date(Date.now() - 30_000).toISOString();
        return response({ updatedAt: fresh, bookmakers: { Bet365: [{ name: 'ML', updatedAt: fresh, odds: [{ home: 2.05, draw: 3.10, away: 3.30 }] }] } });
      }
      return response({});
    }
    return apiFootballFetch([], { hasBet365: false })(url);
  };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test', BETPRO_ODDS_API_IO_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.equal(result.metrics.diagnostics.primary, 'api-football-ultra');
  assert.equal(result.metrics.diagnostics.fallback, 'odds-api-io');
  assert.equal(result.metrics.joined, 7);
  assert.equal(result.accepted.every(hasValidBet365Reference), true);
  // 3 unique fixture+market/selection recovery keys (home/draw/away), each reused across every
  // row sharing that identity (2-3 rows per selection = 7 rows total) -- never one recovery
  // attempt per row.
  assert.equal(result.metrics.diagnostics.uniqueRecoveryKeys, 3);
  assert.equal(result.metrics.diagnostics.reusedBet365References, 4);
  assert.deepEqual(oddsApiIoCalls, ['/v3/events', '/v3/odds']);
});

test('gracefully reports zero coverage when neither provider has real data, without throwing', async () => {
  const accepted = [opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 })];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'api.odds-api.io') return response({ events: [] });
    return apiFootballFetch([], { hasBet365: false })(url);
  };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test', BETPRO_ODDS_API_IO_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.equal(result.metrics.unmatched, 1);
  assert.equal(result.accepted.every(item => !hasValidBet365Reference(item)), true);
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the "skip a hopeless event"
// pre-filter (eventHasBet365DecisivePotential) previously required 2+ OTHER complete bookmakers
// before a fresh Bet365 quote could possibly reach MIN_VALID_BOOKMAKERS=3. Under Bet365-only
// (MIN_VALID_BOOKMAKERS=1), a fresh Bet365 quote is ALWAYS sufficient on its own, so no event is
// ever "impossible" anymore -- buildBet365DecisivePotentialIndex now short-circuits to treat
// every event as decisive, and the odds-api.io fallback is genuinely attempted even for an event
// with zero other bookmaker depth. Verified empirically against the current code.
test('still attempts the odds-api.io fallback for an event with no peer bookmaker depth, since Bet365 alone would be enough', async () => {
  const accepted = [opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 })];
  let oddsApiIoCalled = false;
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'api.odds-api.io') { oddsApiIoCalled = true; return response({ events: [] }); }
    return apiFootballFetch([], { hasBet365: false })(url);
  };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test', BETPRO_ODDS_API_IO_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.equal(oddsApiIoCalled, true);
  assert.equal(result.metrics.diagnostics.fallback, 'odds-api-io');
  assert.equal(result.metrics.diagnostics.rawUncovered, 1);
  assert.equal(result.metrics.diagnostics.uniqueRecoveryKeys, 1);
  assert.equal(result.metrics.diagnostics.skippedImpossibleRecovery, 0);
  assert.equal(result.accepted.every(item => !hasValidBet365Reference(item)), true, 'the mocked odds-api.io catalog genuinely has no matching event, so it still ends up uncovered -- but it was actually tried, not pre-emptively skipped');
});

// Mixed cycle: both events are now genuinely attempted (no "hopeless" pre-filter under
// Bet365-only), but evt-2 still ends up uncovered because odds-api.io's real catalog simply
// doesn't contain it -- proving the real outcome (who gets covered) is unchanged even though the
// pre-filter that used to shortcut this decision no longer exists.
test('mixed cycle: both events are attempted; only the one odds-api.io genuinely covers ends up with a real Bet365 reference', async () => {
  const accepted = [
    opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 }),
    ...withBet365DecisivePotential('evt-1', 'Real Betis', 'Sevilla'),
    opportunity({ eventId: 'evt-2', homeTeam: 'Villarreal', awayTeam: 'Getafe', selection: 'home', odd: 1.9 })
  ];
  const oddsApiIoCalls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'api.odds-api.io') {
      oddsApiIoCalls.push(parsed.pathname);
      if (parsed.pathname === '/v3/events') return response([{ id: 'evt-1', date: KICKOFF, home: 'Real Betis', away: 'Sevilla', league: { name: 'Test League' } }]);
      if (parsed.pathname === '/v3/odds') {
        const fresh = new Date(Date.now() - 30_000).toISOString();
        return response({ updatedAt: fresh, bookmakers: { Bet365: [{ name: 'ML', updatedAt: fresh, odds: [{ home: 2.05, draw: 3.10, away: 3.30 }] }] } });
      }
      return response({});
    }
    return apiFootballFetch([], { hasBet365: false })(url);
  };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test', BETPRO_ODDS_API_IO_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.equal(result.metrics.diagnostics.rawUncovered, 8);
  assert.equal(result.metrics.diagnostics.skippedImpossibleRecovery, 0);
  assert.equal(result.metrics.diagnostics.uniqueRecoveryKeys, 4);
  assert.equal(oddsApiIoCalls.filter(pathname => pathname === '/v3/odds').length, 1);
  const evt1Items = result.accepted.filter(item => item.eventId === 'evt-1');
  const evt2Items = result.accepted.filter(item => item.eventId === 'evt-2');
  assert.equal(evt1Items.every(hasValidBet365Reference), true);
  assert.equal(evt2Items.every(item => !hasValidBet365Reference(item)), true);
});

test('every distinct event in the same cycle gets a real API-Football attempt, not just the first', async () => {
  const accepted = [
    opportunity({ eventId: 'evt-1', homeTeam: 'Real Betis', awayTeam: 'Sevilla', selection: 'home', odd: 2.2 }),
    ...withBet365DecisivePotential('evt-1', 'Real Betis', 'Sevilla'),
    opportunity({ eventId: 'evt-2', homeTeam: 'Villarreal', awayTeam: 'Getafe', selection: 'home', odd: 1.9 }),
    ...withBet365DecisivePotential('evt-2', 'Villarreal', 'Getafe')
  ];
  const fixturesByEvent = { 'Real Betis': fixturesPayload({ id: 777, home: 'Real Betis', away: 'Sevilla' }), 'Villarreal': fixturesPayload({ id: 888, home: 'Villarreal', away: 'Getafe' }) };
  const calls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname + ':' + (parsed.searchParams.get('fixture') || ''));
    if (parsed.pathname === '/fixtures') return response({ response: [...fixturesByEvent['Real Betis'].response, ...fixturesByEvent['Villarreal'].response] });
    if (parsed.pathname === '/odds') {
      const fixtureId = Number(parsed.searchParams.get('fixture'));
      if (fixtureId === 777) return response(bet365OddsPayload({ id: 777, home: 'Real Betis', away: 'Sevilla' }));
      if (fixtureId === 888) return response(bet365OddsPayload({ id: 888, home: 'Villarreal', away: 'Getafe' }));
    }
    throw new Error(`unexpected:${url}`);
  };
  // The 2026-09-10 historical-model preselection stage (preselectEventsByHistoricalModel ->
  // joinIntelligenceEvidence) also calls /fixtures, once per distinct event around its kickoff
  // date, for an unrelated purpose (recent-form scoring) that predates and is independent of the
  // batched candidate-matching lookup this test targets. Marking where that stage ends via
  // onSubStage keeps this assertion scoped to the actual targeted lookup instead of being thrown
  // off by that separate, already-deduplicated call site.
  let targetedLookupStartIndex = 0;
  const onSubStage = async (name) => { if (name === 'apiFootballBet365LookupStarting') targetedLookupStartIndex = calls.length; };
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl, onSubStage });
  assert.equal(result.metrics.joined, 14, 'both distinct events get a real Bet365 match, not just the first, across every real quote row for each event');
  assert.equal(result.accepted.every(hasValidBet365Reference), true);
  const targetedLookupCalls = calls.slice(targetedLookupStartIndex);
  assert.equal(targetedLookupCalls.filter(c => c.startsWith('/odds:')).length, 2, 'a real odds request was made per distinct event');
  // 2026-08-12 CEO efficiency directive: both events share the same real date, so the batched
  // targeted lookup must request /fixtures for that date exactly once, not once per event.
  assert.equal(targetedLookupCalls.filter(c => c.startsWith('/fixtures')).length, 1, 'the shared date\'s fixture catalogue is only requested once for the whole batch');
});
