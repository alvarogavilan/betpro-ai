const test = require('node:test');
const assert = require('node:assert/strict');
const {
  competitionLiquidityScore,
  prioritizeCandidates,
  fetchBet365PrematchEvents
} = require('../../src/ingestion/odds-api-io-bet365-adapter');
const {
  bet365RecoveryFreshPeerDepth,
  prioritizeBet365RecoveryCandidates
} = require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

// Issue #837 (CEO 2026-08-04 directive): prioritize real high-liquidity, near-kickoff fixtures
// so the bounded candidate scan (MAX_SCAN_LIMIT / scanLimit downstream) spends its few real
// API-Football calls on fixtures most likely to still have a fresh third quote.

test('competitionLiquidityScore recognizes well-known top-flight competitions and nothing else', () => {
  assert.equal(competitionLiquidityScore('Premier League'), 1);
  assert.equal(competitionLiquidityScore('LaLiga'), 1);
  assert.equal(competitionLiquidityScore('UEFA Champions League'), 1);
  assert.equal(competitionLiquidityScore('Bundesliga 2'), 1); // matches on "Bundesliga" substring
  assert.equal(competitionLiquidityScore('Regional Amateur Cup'), 0);
  assert.equal(competitionLiquidityScore(''), 0);
  assert.equal(competitionLiquidityScore(undefined), 0);
});

test('prioritizeCandidates sorts high-liquidity competitions first, then by soonest kickoff', () => {
  const events = [
    { id:'minor-soon', competition:'Regional Amateur Cup', startsAt:'2026-08-04T23:00:00.000Z' },
    { id:'major-later', competition:'Premier League', startsAt:'2026-08-05T18:00:00.000Z' },
    { id:'major-soon', competition:'La Liga', startsAt:'2026-08-04T22:00:00.000Z' },
    { id:'minor-later', competition:'Regional Amateur Cup', startsAt:'2026-08-05T12:00:00.000Z' }
  ];
  const sorted = prioritizeCandidates(events).map(event => event.id);
  assert.deepEqual(sorted, ['major-soon', 'major-later', 'minor-soon', 'minor-later']);
});

test('prioritizeCandidates never drops or mutates unrecognized competitions, only reorders', () => {
  const events = [
    { id:'a', competition:'Unknown League', startsAt:'2026-08-04T22:00:00.000Z' },
    { id:'b', competition:'Another Unknown', startsAt:'2026-08-04T21:00:00.000Z' }
  ];
  const sorted = prioritizeCandidates(events);
  assert.equal(sorted.length, 2);
  assert.deepEqual(sorted.map(event => event.id), ['b', 'a']);
  assert.deepEqual(events.map(event => event.id), ['a', 'b']);
});

test('fetchBet365PrematchEvents returns the live catalog already prioritized', async () => {
  const nowMs = Date.parse('2026-08-04T22:50:00.000Z');
  const payload = [
    { id:'minor', date:'2026-08-04T23:30:00.000Z', home:'Minor Home', away:'Minor Away', league:{ name:'Regional Amateur Cup' } },
    { id:'major', date:'2026-08-05T10:00:00.000Z', home:'Major Home', away:'Major Away', league:{ name:'Premier League' } }
  ];
  const events = await fetchBet365PrematchEvents(
    { BETPRO_ODDS_API_IO_KEY:'test' },
    async () => ({ ok:true, json: async () => payload }),
    nowMs
  );
  assert.deepEqual(events.map(event => event.id), ['major', 'minor']);
});

test('Bet365 recovery spends the bounded fallback on fresh complete peers before deeper stale peers', () => {
  const nowMs = Date.parse('2026-08-13T17:00:00.000Z');
  const rows = (bookmaker, timestamp) => ['home','draw','away'].map((selection,index) => ({
    bookmaker,
    market:'match_winner',
    period:'full_match',
    selection,
    decimalOdd:1.8 + index * 0.3,
    timestamp
  }));
  const stale = {
    id:'stale-deep',
    startsAt:'2026-08-13T18:00:00.000Z',
    odds:['A','B','C','D'].flatMap(bookmaker => rows(bookmaker,'2026-08-13T16:40:00.000Z'))
  };
  const fresh = {
    id:'fresh-two',
    startsAt:'2026-08-13T18:30:00.000Z',
    odds:['E','F'].flatMap(bookmaker => rows(bookmaker,'2026-08-13T16:58:00.000Z'))
  };

  assert.equal(bet365RecoveryFreshPeerDepth(stale,nowMs),0);
  assert.equal(bet365RecoveryFreshPeerDepth(fresh,nowMs),2);
  assert.deepEqual(prioritizeBet365RecoveryCandidates([stale,fresh],nowMs).map(event => event.id),['fresh-two','stale-deep']);
});
