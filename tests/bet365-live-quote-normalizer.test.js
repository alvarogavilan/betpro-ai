const test=require('node:test');
const assert=require('node:assert/strict');
const { normalizeBet365LiveQuotes,verifyBet365LiveCandidate,bet365PayloadDiagnostics,MAX_LIVE_QUOTE_AGE_MS }=require('../src/intelligence/bet365-live-quote-normalizer');

// Regression policy: a LIVE total can only be verified when the exact Bet365 market label,
// selection and line are present in a fresh quote; synthetic score-derived lines are forbidden.
const nowMs=Date.parse('2026-07-15T20:30:00.000Z');

function payload(updatedAt='2026-07-15T20:29:30.000Z'){
  return { updatedAt,bookmakers:{ Bet365:[
    { name:'Next Goal',period:'live',odds:[{ selection:'home',decimalOdd:2.05 }] },
    { name:'Total Goals',period:'live',odds:[{ selection:'over',line:2.5,decimalOdd:1.91 },{ selection:'under',line:2.5,decimalOdd:1.95 }] },
    { name:'Total Corners',period:'full_match',odds:[{ selection:'over',line:9.5,decimalOdd:1.88 }] }
  ] } };
}

test('normalizes fresh Bet365 live quotes with exact market, selection and line',()=>{
  const quotes=normalizeBet365LiveQuotes(payload(),nowMs);
  assert.equal(quotes.length,4);
  assert.deepEqual(quotes[0],{ bookmaker:'Bet365',sourceBookmaker:'Bet365',market:'next_goal',period:'live',selection:'home',line:null,timestamp:'2026-07-15T20:29:30.000Z',decimalOdd:2.05,sourceMarketLabel:'Next Goal' });
  assert.equal(quotes[1].market,'total_goals');
  assert.equal(quotes[1].line,2.5);
});

test('treats Bet365 full_match as the same live full-match period for exact verification',()=>{
  const quotes=normalizeBet365LiveQuotes(payload(),nowMs);
  const corners=quotes.find(row=>row.market==='total_corners'&&row.line===9.5);
  assert.ok(corners);
  assert.equal(corners.period,'live');
  const verified=verifyBet365LiveCandidate({ market:'corners_live',selection:'over',line:9.5 },quotes);
  assert.equal(verified.verified,true);
  assert.equal(verified.quote.period,'live');
  assert.equal(verified.quote.decimalOdd,1.88);
});

test('rejects stale live quotes',()=>{
  const stale=new Date(nowMs-MAX_LIVE_QUOTE_AGE_MS-1).toISOString();
  assert.deepEqual(normalizeBet365LiveQuotes(payload(stale),nowMs),[]);
});

test('verifies only an exact Bet365 candidate and preserves human review',()=>{
  const quotes=normalizeBet365LiveQuotes(payload(),nowMs);
  const verified=verifyBet365LiveCandidate({ market:'total_goals_live',selection:'over',line:2.5 },quotes);
  assert.equal(verified.verified,true);
  assert.equal(verified.quote.bookmaker,'Bet365');
  assert.equal(verified.humanReviewRequired,true);

  const wrongLine=verifyBet365LiveCandidate({ market:'total_goals_live',selection:'over',line:3.5 },quotes);
  assert.equal(wrongLine.verified,false);
  assert.equal(wrongLine.status,'BET365_LIVE_QUOTE_MISSING');
});

test('never accepts another bookmaker as the mandatory reference',()=>{
  const result=verifyBet365LiveCandidate({ market:'next_goal',selection:'home' },[{ bookmaker:'Peer One',market:'next_goal',selection:'home',line:null,decimalOdd:2,timestamp:'2026-07-15T20:29:30.000Z' }]);
  assert.equal(result.verified,false);
});

test('bet365PayloadDiagnostics counts raw rows through each stage without changing normalization',()=>{
  const diagnostics=bet365PayloadDiagnostics(payload(),nowMs);
  assert.equal(diagnostics.bookmakersReceivedCount,1);
  assert.deepEqual(diagnostics.bookmakersReceived,['Bet365']);
  assert.equal(diagnostics.bet365MarketBlocksRaw,3);
  assert.equal(diagnostics.bet365RowsRaw,4);
  assert.equal(diagnostics.bet365RowsWithCanonicalMarket,4);
  assert.equal(diagnostics.bet365RowsWithValidSelectionAndOdd,4);
  assert.equal(diagnostics.bet365RowsFresh,4);
  assert.equal(diagnostics.bet365RowsStaleDropped,0);
  assert.deepEqual(diagnostics.canonicalMarketsPresent,['next_goal','total_corners','total_goals']);
  assert.deepEqual(diagnostics.selectionsPresent,['home','over','under']);
  assert.deepEqual(diagnostics.linesPresent,[2.5,9.5]);
});

test('bet365PayloadDiagnostics distinguishes a row that exists but is dropped by the freshness gate from a row that never existed',()=>{
  const stale=new Date(nowMs-MAX_LIVE_QUOTE_AGE_MS-1).toISOString();
  const diagnostics=bet365PayloadDiagnostics(payload(stale),nowMs);
  assert.equal(diagnostics.bet365RowsWithValidSelectionAndOdd,4);
  assert.equal(diagnostics.bet365RowsFresh,0);
  assert.equal(diagnostics.bet365RowsStaleDropped,4);
  assert.deepEqual(diagnostics.canonicalMarketsPresent,[]);
  assert.deepEqual(normalizeBet365LiveQuotes(payload(stale),nowMs),[]);
});

test('bet365PayloadDiagnostics exposes age bands without relaxing the existing 60 second LIVE gate',()=>{
  const diagnosticPayload={ bookmakers:{ Bet365:[{ name:'Total Goals',period:'live',odds:[
    { selection:'over',line:1.5,decimalOdd:2.01,updatedAt:new Date(nowMs-30_000).toISOString() },
    { selection:'over',line:2.5,decimalOdd:1.91,updatedAt:new Date(nowMs-120_000).toISOString() },
    { selection:'under',line:2.5,decimalOdd:1.95,updatedAt:new Date(nowMs-600_000).toISOString() },
    { selection:'away',decimalOdd:2.2,updatedAt:new Date(nowMs-960_000).toISOString() },
    { selection:'draw',decimalOdd:3.1 }
  ] }] } };
  const diagnostics=bet365PayloadDiagnostics(diagnosticPayload,nowMs);
  assert.equal(diagnostics.bet365RowsWithValidSelectionAndOdd,5);
  assert.equal(diagnostics.bet365RowsTimestampParseable,4);
  assert.equal(diagnostics.bet365RowsTimestampUnparseable,1);
  assert.equal(diagnostics.bet365RowsTimestampFuture,0);
  assert.deepEqual(diagnostics.bet365TimestampSourceCounts,{ row:4,market:0,payload:0,missing:1 });
  assert.equal(diagnostics.bet365RowsAgeWithin60s,1);
  assert.equal(diagnostics.bet365RowsAge60To900s,2);
  assert.equal(diagnostics.bet365RowsAgeOver900s,1);
  assert.equal(diagnostics.bet365YoungestAgeSeconds,30);
  assert.equal(diagnostics.bet365OldestAgeSeconds,960);
  assert.equal(diagnostics.bet365RowsFresh,1);
  assert.equal(diagnostics.bet365RowsStaleDropped,4);
  assert.equal(normalizeBet365LiveQuotes(diagnosticPayload,nowMs).length,1);
});

test('bet365PayloadDiagnostics reports timestamp provenance with row then market then payload precedence',()=>{
  const withMarketAndPayload={
    updatedAt:new Date(nowMs-40_000).toISOString(),
    bookmakers:{ Bet365:[
      { name:'Next Goal',updatedAt:new Date(nowMs-50_000).toISOString(),odds:[{ selection:'home',decimalOdd:2.05 }] },
      { name:'Total Goals',odds:[{ selection:'over',line:2.5,decimalOdd:1.91 }] },
      { name:'Total Corners',updatedAt:'not-a-timestamp',odds:[{ selection:'under',line:9.5,decimalOdd:1.88 }] }
    ] }
  };
  const diagnostics=bet365PayloadDiagnostics(withMarketAndPayload,nowMs);
  assert.deepEqual(diagnostics.bet365TimestampSourceCounts,{ row:0,market:2,payload:1,missing:0 });
  assert.equal(diagnostics.bet365RowsTimestampParseable,2);
  assert.equal(diagnostics.bet365RowsTimestampUnparseable,1);
  assert.equal(diagnostics.bet365RowsAgeWithin60s,2);
});

test('bet365PayloadDiagnostics runs synchronously over the given payload only, making no network call',()=>{
  const originalFetch=global.fetch;
  global.fetch=()=>{throw new Error('bet365PayloadDiagnostics must never call fetch');};
  try{
    const result=bet365PayloadDiagnostics(payload(),nowMs);
    assert.equal(result instanceof Promise,false);
    assert.equal(result.bet365RowsRaw,4);
  }finally{ global.fetch=originalFetch; }
});
