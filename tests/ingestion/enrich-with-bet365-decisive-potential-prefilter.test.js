const test = require('node:test');
const assert = require('node:assert/strict');
const { enrichWithBet365, eventHasBet365DecisivePotential } = require('../../src/ingestion/feed-pipeline');

// 2026-08-14 CEO diagnostic directive: real KV-persisted stage progress from a killed production
// run (workflow 31808663589) showed enrichWithBet365 alone consuming ~179 of ~221 real seconds
// before the platform killed the request -- its API-Football calls are serialized through a
// shared per-minute rate limiter that can force each queued request to wait up to the full
// remaining rate-limit window. These tests verify the cheap, no-I/O pre-filter that skips the
// expensive external Bet365 lookup for an event that could never reach MIN_VALID_BOOKMAKERS=3
// even with a fresh Bet365 quote -- and confirm it never blocks an event that genuinely could.
const KICKOFF = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

function quote({ eventId, homeTeam = 'Real Betis', awayTeam = 'Sevilla', selection, bookmaker, kickoff = KICKOFF }) {
  return {
    opportunityId: `${eventId}-${bookmaker}-${selection}`,
    eventId, homeTeam, awayTeam, kickoff,
    market: 'match_winner', selection, odd: 2, entryOdd: 2, currentOdd: 2,
    bookmaker, provider: bookmaker,
    quoteTimestamp: new Date(Date.now() - 60_000).toISOString()
  };
}
function completeBookmaker(eventId, bookmaker) {
  return ['home', 'draw', 'away'].map(selection => quote({ eventId, selection, bookmaker }));
}

test('eventHasBet365DecisivePotential is false with zero other bookmakers -- a fresh Bet365 quote alone can never reach 3', () => {
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), false);
});

test('eventHasBet365DecisivePotential is false with only one complete OTHER bookmaker -- Bet365 would make 2, still short of 3', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), false);
});

test('eventHasBet365DecisivePotential is true with two complete OTHER bookmakers -- Bet365 would be the deciding third', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), ...completeBookmaker('evt-1', 'Marathonbet')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential ignores an incomplete bookmaker (missing a required selection)', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Marathonbet' })];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), false);
});

test('eventHasBet365DecisivePotential never counts a Bet365-labeled row as one of the OTHER bookmakers', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), ...completeBookmaker('evt-1', 'Bet365')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), false);
});

test('eventHasBet365DecisivePotential is true if ANY market for the event has enough other-bookmaker depth, even if another market does not', () => {
  const thinMarket = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  const deepMarket = ['over', 'under'].flatMap(selection => ['Pinnacle', 'Marathonbet'].map(bookmaker => ({ ...quote({ eventId: 'evt-1', selection, bookmaker }), market: 'total_goals_over_2_5', line: 2.5 })));
  assert.equal(eventHasBet365DecisivePotential([...thinMarket, ...deepMarket], 'evt-1'), true);
});

test('enrichWithBet365 skips the real external Bet365 lookup entirely when no candidate has decisive potential, without throwing or fabricating a match', async () => {
  let apiFootballCalls = 0;
  const fetchImpl = async () => { apiFootballCalls += 1; throw new Error('must never be called for a doomed candidate'); };
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.equal(apiFootballCalls, 0, 'the expensive/rate-limited external call must never be attempted for an event with no real chance of reaching MIN_VALID_BOOKMAKERS');
  assert.equal(result.metrics.unmatched, 1);
  assert.equal(result.metrics.diagnostics.apiFootball.attempted, false);
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 1);
});

test('enrichWithBet365 reports sub-stage progress via onSubStage right before and after the real external Bet365 lookup', async () => {
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/fixtures') return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [{ fixture: { id: 777, date: KICKOFF }, league: { name: 'Test League' }, teams: { home: { name: 'Real Betis' }, away: { name: 'Sevilla' } } }] }) };
    if (parsed.pathname === '/odds') return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) };
    throw new Error(`unexpected:${url}`);
  };
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), ...completeBookmaker('evt-1', 'Marathonbet')];
  const events = [];
  const onSubStage = async (name, detail) => { events.push({ name, detail }); };
  await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl, onSubStage });
  const names = events.map(e => e.name);
  assert.deepEqual(names, ['bet365CandidatesFiltered', 'apiFootballBet365LookupStarting', 'apiFootballBet365LookupCompleted']);
  assert.equal(events[0].detail.decisiveEventCandidates, 1);
  assert.equal(events[0].detail.skippedNoBet365Potential, 0);
});

test('enrichWithBet365 reports bet365CandidatesFiltered but skips the lookup-start/complete markers when nothing is decisive', async () => {
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  const events = [];
  const onSubStage = async (name, detail) => { events.push({ name, detail }); };
  await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('must never be called'); }, onSubStage });
  assert.deepEqual(events.map(e => e.name), ['bet365CandidatesFiltered']);
  assert.equal(events[0].detail.skippedNoBet365Potential, 1);
});

test('enrichWithBet365 still attempts the real external Bet365 lookup for a candidate that genuinely has decisive potential, alongside one that does not', async () => {
  const calls = [];
  const fetchImpl = async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/fixtures') return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [{ fixture: { id: 777, date: KICKOFF }, league: { name: 'Test League' }, teams: { home: { name: 'Real Betis' }, away: { name: 'Sevilla' } } }] }) };
    if (parsed.pathname === '/odds') {
      const fresh = new Date(Date.now() - 60_000).toISOString();
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [{ fixture: { id: 777, date: KICKOFF }, league: { name: 'Test League' }, teams: { home: { name: 'Real Betis' }, away: { name: 'Sevilla' } }, update: fresh, bookmakers: [{ id: 8, name: 'Bet365', bets: [{ id: 1, name: 'Match Winner', values: [{ value: 'Home', odd: '2.10' }, { value: 'Draw', odd: '3.20' }, { value: 'Away', odd: '3.40' }] }] }] }] }) };
    }
    throw new Error(`unexpected:${url}`);
  };
  const accepted = [
    ...completeBookmaker('evt-1', 'Pinnacle'), ...completeBookmaker('evt-1', 'Marathonbet'),
    quote({ eventId: 'evt-2', homeTeam: 'Villarreal', awayTeam: 'Getafe', selection: 'home', bookmaker: 'Pinnacle' })
  ];
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl });
  assert.ok(calls.includes('/odds'), 'the decisive candidate (evt-1) must still get a real external attempt');
  assert.equal(result.metrics.diagnostics.apiFootball.uniqueEventsAttempted, 1, 'only the decisive candidate was attempted, not the doomed one');
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 1, 'the doomed evt-2 candidate was skipped, not silently dropped');
});
