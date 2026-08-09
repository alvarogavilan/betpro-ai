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

test('fresh inline Bet365 in exact consensus satisfies mandatory Bet365 even when another bookmaker has best price', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Bet365',2.00,3.30,3.70,fresh),
    ...book('Pinnacle',2.12,3.25,3.55,fresh),
    ...book('Betfair',2.08,3.35,3.60,fresh)
  ],rejected,now);
  const home=consensus.find(row=>row.selection==='home' && row.consensusTrace?.validBookmakers===3);
  assert.ok(home);
  assert.equal(home.bookmaker,'Pinnacle');
  assert.ok(home.availableOdds.some(row=>row.bookmaker==='Bet365'));
  const attached=attachInlineBet365Reference(home);
  assert.equal(attached.bet365Reference.bookmaker,'Bet365');
  assert.equal(attached.bet365Reference.decimalOdd,2.00);
  assert.equal(attached.bet365Reference.source,'inline_consensus_quote');
  const coverage=crossProviderCoverage([attached],{required:true});
  assert.equal(coverage.covered.length,1);
  assert.equal(coverage.metrics.reason,null);
});

test('three fresh peers without Bet365 still fail mandatory Bet365 coverage', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Pinnacle',2.12,3.25,3.55,fresh),
    ...book('Betfair',2.08,3.35,3.60,fresh),
    ...book('William Hill',2.05,3.28,3.62,fresh)
  ],rejected,now);
  const home=consensus.find(row=>row.selection==='home' && row.consensusTrace?.validBookmakers===3);
  assert.ok(home);
  const coverage=crossProviderCoverage([attachInlineBet365Reference(home)],{required:true});
  assert.equal(coverage.covered.length,0);
  assert.equal(coverage.metrics.reason,'BET365_REFERENCE_NOT_COVERED');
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

test('Bet365 feed-tier duplicate does not create a third canonical bookmaker', () => {
  const now=Date.now(), fresh=new Date(now-30_000).toISOString(), rejected=[];
  const consensus=buildMarketConsensus([
    ...book('Bet365',2.00,3.30,3.70,fresh),
    ...book('Bet365 (no latency)',2.00,3.30,3.70,fresh),
    ...book('Pinnacle',2.12,3.25,3.55,fresh)
  ],rejected,now);
  assert.equal(consensus.some(row=>row.consensusTrace?.validBookmakers>=3),false);
  assert.ok(rejected.some(row=>row.reason==='insufficient_bookmakers'));
});
