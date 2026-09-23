const test = require('node:test');
const assert = require('node:assert/strict');
const { enrichWithBet365, eventHasBet365DecisivePotential } = require('../../src/ingestion/feed-pipeline');

// 2026-08-14 CEO diagnostic directive (superseded 2026-09-03, issue #837, owner-authorized
// Bet365-only policy): this pre-filter originally skipped the expensive external Bet365 lookup
// for an event that could never reach the old MIN_VALID_BOOKMAKERS=3 even with a fresh Bet365
// quote added. Under Bet365-only pricing (MIN_VALID_BOOKMAKERS=1), a fresh Bet365 quote is ALWAYS
// sufficient on its own, so buildBet365DecisivePotentialIndex/eventHasBet365DecisivePotential now
// short-circuit to treat every event as decisive regardless of peer-bookmaker depth -- the
// detailed OTHER-bookmaker-counting logic below still exists in the source (for a hypothetical
// future MIN_VALID_BOOKMAKERS>1) but is unreachable in production today. These tests now verify
// the real, current behavior: nothing is ever skipped, verified empirically against the code.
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

test('eventHasBet365DecisivePotential is true with zero other bookmakers -- Bet365 alone is now sufficient', () => {
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is true with only one complete OTHER bookmaker', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is true with two complete OTHER bookmakers', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), ...completeBookmaker('evt-1', 'Marathonbet')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is true even with an incomplete bookmaker (missing a required selection)', () => {
  const accepted = [...completeBookmaker('evt-1', 'Pinnacle'), quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Marathonbet' })];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is true even when the only rows present are already Bet365-labeled', () => {
  const accepted = [...completeBookmaker('evt-1', 'Bet365')];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is true for an event with any accepted row at all, regardless of market depth', () => {
  const thinMarket = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  assert.equal(eventHasBet365DecisivePotential(thinMarket, 'evt-1'), true);
});

test('eventHasBet365DecisivePotential is false for an event with zero accepted rows at all', () => {
  const accepted = [quote({ eventId: 'evt-2', selection: 'home', bookmaker: 'Pinnacle' })];
  assert.equal(eventHasBet365DecisivePotential(accepted, 'evt-1'), false, 'an event never present in the accepted set at all has nothing to be decisive about');
});

test('enrichWithBet365 still attempts the real external Bet365 lookup for a single-bookmaker event, never skipping it, and never fabricates a match when nothing is found', async () => {
  let apiFootballCalls = 0;
  // The 2026-09-10 historical-model preselection stage (preselectEventsByHistoricalModel) also
  // calls out to this same generic fetchImpl for recent-form scoring, ahead of the targeted
  // Bet365 lookup this test verifies -- unrelated to whether that lookup itself was skipped.
  // Only count calls made from the 'apiFootballBet365LookupStarting' onSubStage marker onward.
  let counting = false;
  const onSubStage = async (name) => { if (name === 'apiFootballBet365LookupStarting') counting = true; };
  const fetchImpl = async () => { if (counting) apiFootballCalls += 1; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  const result = await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl, onSubStage });
  assert.equal(apiFootballCalls, 1, 'Bet365 alone would be sufficient, so the real external call must now be attempted even for a single-bookmaker event');
  assert.equal(result.metrics.unmatched, 1, 'the mocked provider genuinely has no matching fixture, so it correctly ends up unmatched -- not fabricated');
  assert.equal(result.metrics.diagnostics.apiFootball.attempted, true);
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 0);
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

test('enrichWithBet365 always reports the lookup-start/complete markers now, since no event is ever skipped as hopeless', async () => {
  const accepted = [quote({ eventId: 'evt-1', selection: 'home', bookmaker: 'Pinnacle' })];
  const events = [];
  const onSubStage = async (name, detail) => { events.push({ name, detail }); };
  const fetchImpl = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) });
  await enrichWithBet365({ accepted, env: { BETPRO_API_FOOTBALL_KEY: 'test' }, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl, onSubStage });
  assert.deepEqual(events.map(e => e.name), ['bet365CandidatesFiltered', 'apiFootballBet365LookupStarting', 'apiFootballBet365LookupCompleted']);
  assert.equal(events[0].detail.skippedNoBet365Potential, 0);
});

test('enrichWithBet365 attempts the real external Bet365 lookup for every distinct event in the cycle, since none is ever hopeless under Bet365-only', async () => {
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
  assert.ok(calls.includes('/odds'), 'evt-1 must get a real external attempt');
  assert.equal(result.metrics.diagnostics.apiFootball.uniqueEventsAttempted, 2, 'both evt-1 and evt-2 are attempted -- Bet365 alone would be enough for either');
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 0, 'nothing is ever skipped as hopeless under Bet365-only');
});
