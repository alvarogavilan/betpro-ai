const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMarketConsensus, attachInlineBet365Reference, crossProviderCoverage } = require('../../src/ingestion/feed-pipeline');

function quote(bookmaker, selection, odd, timestamp) {
  return {
    opportunityId:`${bookmaker}-${selection}`,
    eventId:'real-event-1', sport:'football', competition:'Test League',
    startTime:new Date(Date.now()+3600_000).toISOString(), kickoff:new Date(Date.now()+3600_000).toISOString(),
    homeTeam:'Home', awayTeam:'Away', market:'match_winner', family:'match_winner', period:'full_match', line:null,
    selection, odd, entryOdd:odd, currentOdd:odd, bookmaker, provider:bookmaker, quoteTimestamp:timestamp,
    status:'PRE_MATCH', quoteStatus:'VERIFICADA', radarState:'ANALYZE', ruleStatus:'UNKNOWN', reasonCodes:[], blockedReasons:[]
  };
}
function book(bookmaker, home, draw, away, timestamp) {
  return [quote(bookmaker,'home',home,timestamp),quote(bookmaker,'draw',draw,timestamp),quote(bookmaker,'away',away,timestamp)];
}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): buildMarketConsensus's first loop
// now discards every non-Bet365 row before it ever reaches grouping (PR #1324), so Bet365 is
// always the sole pricing source -- a peer with a better price is simply invisible, never wins.
// `consensusTrace.validBookmakers` is now always 1 (Bet365 alone), never 3. Verified empirically.
test('Bet365 is always the pricing source; a peer with a better price is invisible (discarded before grouping)', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Bet365',2.00,3.30,3.70,fresh),
    ...book('Pinnacle',2.12,3.25,3.55,fresh),
    ...book('Betfair',2.08,3.35,3.60,fresh)
  ],rejected,now);
  const home=consensus.find(row=>row.selection==='home');
  assert.ok(home);
  assert.equal(home.bookmaker,'Bet365');
  assert.equal(home.odd,2.00);
  assert.equal(home.consensusTrace.validBookmakers,1);
  assert.deepEqual(home.availableOdds.map(row=>row.bookmaker),['Bet365'],'Pinnacle/Betfair never survive normalization under Bet365-only');
  const attached=attachInlineBet365Reference(home);
  assert.equal(attached.bet365Reference.bookmaker,'Bet365');
  assert.equal(attached.bet365Reference.decimalOdd,2.00);
  assert.equal(attached.bet365Reference.source,'inline_consensus_quote');
  const coverage=crossProviderCoverage([attached],{required:true});
  assert.equal(coverage.covered.length,1);
  assert.equal(coverage.metrics.reason,null);
});

// 2026-09-03: with zero Bet365 rows present at all, every row is discarded silently at the very
// first filter (never reaching `grouped`), so buildMarketConsensus now produces NO output at all
// for this event -- not an explicit BLOCKED/rejected entry, just genuine silence. This mirrors the
// same class of change already verified in tests/ingestion/feed-pipeline.test.js.
test('three fresh peers without Bet365 produce no consensus output at all (silently discarded, never priced)', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Pinnacle',2.12,3.25,3.55,fresh),
    ...book('Betfair',2.08,3.35,3.60,fresh),
    ...book('William Hill',2.05,3.28,3.62,fresh)
  ],rejected,now);
  assert.equal(consensus.length,0);
  assert.equal(rejected.length,0,'these rows are filtered before ever reaching the reject/accept accounting stage');
});

test('stale Bet365 never satisfies consensus or mandatory coverage', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), stale=new Date(now-(15*60*1000)-1000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Bet365',2.00,3.30,3.70,stale),
    ...book('Pinnacle',2.12,3.25,3.55,fresh),
    ...book('Betfair',2.08,3.35,3.60,fresh)
  ],rejected,now);
  assert.ok(rejected.some(row=>row.reason==='stale_quote' && row.item?.bookmaker==='Bet365'));
  assert.equal(consensus.some(row=>row.consensusTrace?.validBookmakers>=3),false);
  const coverage=crossProviderCoverage(consensus,{required:true});
  assert.equal(coverage.covered.length,0);
});

// 2026-09-03: under Bet365-only, Bet365 alone (its feed-tier duplicate correctly canonicalized
// into the same 'bet365' key) is sufficient to price -- Pinnacle is irrelevant either way. This
// candidate is now genuinely ACCEPTED, not rejected as insufficient.
test('Bet365 feed-tier duplicate does not create a second canonical bookmaker, and Bet365 alone is still sufficient to price', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Bet365',2.00,3.30,3.70,fresh),
    ...book('Bet365 (no latency)',2.00,3.30,3.70,fresh),
    ...book('Pinnacle',2.12,3.25,3.55,fresh)
  ],rejected,now);
  const home=consensus.find(row=>row.selection==='home');
  assert.ok(home);
  assert.equal(home.bookmaker,'Bet365');
  assert.equal(home.consensusTrace.validBookmakers,1);
  assert.equal(rejected.some(row=>row.reason==='insufficient_bookmakers'),false);
});
