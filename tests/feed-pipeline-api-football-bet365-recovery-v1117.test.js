const test = require('node:test');
const assert = require('node:assert/strict');

const { enrichWithBet365 } = require('../src/ingestion/feed-pipeline');

function decisiveRows() {
  const kickoff = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const rows = [];
  for (const bookmaker of ['Peer One', 'Peer Two']) {
    for (const [selection, odd] of [['home', 2.2], ['draw', 3.2], ['away', 3.4]]) {
      rows.push({
        opportunityId: `${bookmaker}-${selection}`,
        eventId: 'evt-api-football-recovery',
        homeTeam: 'Alpha FC',
        awayTeam: 'Beta FC',
        kickoff,
        startTime: kickoff,
        market: 'match_winner',
        family: 'match_winner',
        period: 'full_match',
        selection,
        bookmaker,
        provider: bookmaker,
        odd,
        currentOdd: odd,
        entryOdd: odd,
        quoteTimestamp: new Date().toISOString(),
        radarState: 'ANALYZE',
        ruleStatus: 'PASSED'
      });
    }
  }
  return rows;
}

function nonDecisiveRows() {
  return decisiveRows().filter(row => row.bookmaker === 'Peer One');
}

function withFreshBet365References(rows) {
  const quoteTimestamp = new Date().toISOString();
  return rows.map(row => ({
    ...row,
    bet365Reference: {
      eventId: row.eventId,
      bookmaker: 'Bet365',
      market: row.market,
      family: row.family,
      period: row.period,
      line: null,
      team: null,
      player: null,
      selection: row.selection,
      decimalOdd: row.odd,
      quoteTimestamp,
      source: 'test_fresh_reference'
    }
  }));
}

test('API-Football selected PREMATCH enters governed Bet365 recovery for decisive missing-Bet365 consensus', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(result.metrics.joined, 0);
  assert.equal(result.accepted.some(row => row.bet365Reference), false);
  assert.equal(subStages.some(stage => stage.name === 'bet365CandidatesFiltered'), true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
  assert.equal(result.metrics.diagnostics.fallback, 'odds_api_io_not_configured');
});

test('API-Football selected PREMATCH reuses fresh Bet365 references without remote recovery', async () => {
  let fetchCalls = 0;
  const rows = withFreshBet365References(decisiveRows());
  const result = await enrichWithBet365({
    accepted: rows,
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { fetchCalls += 1; throw new Error('must not be called'); }
  });

  assert.equal(fetchCalls, 0);
  assert.equal(result.metrics.requested, false);
  assert.equal(result.metrics.unmatched, 0);
  assert.equal(result.metrics.diagnostics.source, 'inline_provider_quote');
  assert.equal(result.metrics.diagnostics.remoteRequestAvoided, true);
  assert.equal(result.accepted.every(row => row.bet365Reference?.bookmaker === 'Bet365'), true);
});

test('API-Football selected PREMATCH attempts Bet365 recovery without requiring peer-bookmaker depth', async () => {
  let fetchCalls = 0;
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: nonDecisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { fetchCalls += 1; throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(fetchCalls, 0, 'missing credentials stop before network, but must not suppress Bet365 recovery admission');
  assert.equal(result.metrics.requested, true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 0);
  assert.equal(result.metrics.diagnostics.fallback, 'odds_api_io_not_configured');
  assert.equal(result.accepted.some(row => row.bet365Reference), false);
});

test('unknown remote provider remains outside Bet365 recovery admission', async () => {
  const subStages = [];
  const rows = decisiveRows();
  const result = await enrichWithBet365({
    accepted: rows,
    env: {},
    source: 'remote',
    selectedProvider: 'unknown-provider',
    fetchImpl: async () => { throw new Error('must not be called'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, false);
  assert.equal(result.accepted, rows);
  assert.deepEqual(subStages, []);
});

test('The Odds API selected PREMATCH retains existing Bet365 recovery admission', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'the-odds-api',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
});

// 2026-09-09 (P0, real production evidence): a real stage-progress snapshot showed
// totalRecoveryEvents:146 with only 8 ever selected and 138 permanently deferred every single
// cycle, because selection was a fixed, non-rotating sort -- the same top-N "most markets" events
// would win forever while the rest could never earn a turn. These prove the fix: the SAME real,
// bounded per-cycle budget (recoveryEventLimit) now rotates which window of the real priority
// ordering gets attempted, using a persisted KV cursor, so a second real cycle picks a genuinely
// different set instead of repeating the first.
class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}
function manyDistinctUncoveredRows(count) {
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const kickoff = new Date(Date.now() + (60 + index) * 60 * 1000).toISOString();
    rows.push({
      opportunityId: `evt-${index}-home`,
      eventId: `evt-${index}`,
      homeTeam: `Home ${index}`,
      awayTeam: `Away ${index}`,
      kickoff,
      startTime: kickoff,
      market: 'match_winner',
      family: 'match_winner',
      period: 'full_match',
      selection: 'home',
      bookmaker: 'Peer One',
      provider: 'Peer One',
      odd: 2.1,
      currentOdd: 2.1,
      entryOdd: 2.1,
      quoteTimestamp: new Date().toISOString(),
      radarState: 'ANALYZE',
      ruleStatus: 'PASSED'
    });
  }
  return rows;
}

test('Bet365 recovery selection rotates across real cycles instead of repeating the same events forever', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const rows = manyDistinctUncoveredRows(20);

  const first = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });
  const second = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });

  const firstDiag = first.metrics.diagnostics, secondDiag = second.metrics.diagnostics;
  assert.equal(firstDiag.totalRecoveryEvents, 20);
  assert.equal(firstDiag.selectedRecoveryEvents, 8);
  assert.equal(firstDiag.deferredRecoveryEvents, 12);
  assert.equal(secondDiag.recoveryRotationCursor, firstDiag.recoveryRotationCursor + 8, 'cursor must advance by the real per-cycle budget');

  const firstIds = new Set(firstDiag.selectedRecoveryEventIdsSample);
  const secondIds = new Set(secondDiag.selectedRecoveryEventIdsSample);
  assert.equal(firstIds.size, 8);
  assert.equal(secondIds.size, 8);
  const overlap = [...firstIds].filter(id => secondIds.has(id));
  assert.ok(overlap.length < 8, `second real cycle must not select the exact same 8 events as the first (overlap=${overlap.length})`);

  // Given 20 real candidates and an 8-per-cycle budget, a third real cycle's rotation must reach
  // into events the first two cycles never touched at all -- proving no candidate is permanently
  // deferred, only bounded per cycle.
  const third = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });
  const thirdIds = new Set(third.metrics.diagnostics.selectedRecoveryEventIdsSample);
  const everTouched = new Set([...firstIds, ...secondIds, ...thirdIds]);
  assert.ok(everTouched.size > 8, `three real cycles must collectively cover more than one cycle's own budget (covered=${everTouched.size})`);
});

// Same real bug, same fix pattern, applied to the EARLIER API-Football primary-recovery cap
// (decisiveEventCandidates.slice(0,12)) -- with more than 12 real decisive candidates in a cycle,
// a plain slice would attempt the exact same leading 12 every single cycle forever.
test('API-Football primary recovery candidate selection also rotates across real cycles',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const rows=manyDistinctUncoveredRows(30);
  const first=await enrichWithBet365({accepted:rows,env,source:'remote',selectedProvider:'api-football',fetchImpl:async()=>{throw new Error('no provider credentials in regression');}});
  const second=await enrichWithBet365({accepted:rows,env,source:'remote',selectedProvider:'api-football',fetchImpl:async()=>{throw new Error('no provider credentials in regression');}});
  const firstIds=new Set(first.metrics.diagnostics.apiFootball.decisiveEventCandidateIdsSample);
  const secondIds=new Set(second.metrics.diagnostics.apiFootball.decisiveEventCandidateIdsSample);
  assert.equal(firstIds.size,12);
  assert.equal(secondIds.size,12);
  const overlap=[...firstIds].filter(id=>secondIds.has(id));
  assert.ok(overlap.length<12,`second real cycle must not attempt the exact same 12 candidates as the first (overlap=${overlap.length})`);
});
