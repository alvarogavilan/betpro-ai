const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyRadarCandidates, candidateFilterCascade } = require('../src/intelligence/live-radar-bet365-verifier');

const nowMs = Date.parse('2026-07-15T20:20:00.000Z');

function radar() {
  return {
    recommendedMarkets: [
      { market:'total_goals_live', selection:'over', line:2.5, minute:63, modelProbability:0.61, evidence:{minute:63,signalCount:5,shots:12,corners:6}, status:'PENDING_MARKET_QUOTE', humanReviewRequired:true },
      { market:'next_goal', selection:'home', minute:63, modelProbability:0.52, evidence:{minute:63,signalCount:4,shots:12,corners:6}, status:'PENDING_MARKET_QUOTE', humanReviewRequired:true }
    ],
    marketCoverage:{ signalled:['total_goals_live','next_goal'],quoted:[],bet365Verified:[],completeForPick:false,blocker:'LIVE_MARKET_QUOTES_REQUIRED' }
  };
}

function payload(rows = {}) {
  return {
    updatedAt:'2026-07-15T20:19:30.000Z',
    bookmakers:{ Bet365:[
      { name:'TOTAL GOALS',period:'live',odds:rows.totals || [] },
      { name:'NEXT GOAL',period:'live',odds:rows.next || [] }
    ] }
  };
}

test('verifies and ranks every live candidate only with exact fresh Bet365 quotes and positive expected value',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.verifiedMarkets.length,2);
  assert.equal(result.rankedVerifiedMarkets.length,2);
  assert.equal(result.pendingMarkets.length,0);
  assert.equal(result.marketCoverage.completeForPick,true);
  assert.equal(result.marketCoverage.blocker,null);
  assert.equal(result.bet365Verification.allVerified,true);
  assert.equal(result.bet365Verification.selectedLineVerified,true);
  assert.ok(result.recommendedMarkets.every(item=>item.bet365Verified));
  assert.ok(result.recommendedMarkets.every(item=>item.humanReviewRequired));
  assert.ok(result.bestVerifiedMarket.expectedValue>0);
});

test('carries fresh multi-bookmaker quotes for zero-call downstream consensus',()=>{
  const input=payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  });
  input.bookmakers['Winamax FR']=[{name:'TOTAL GOALS',period:'live',updatedAt:'2026-07-15T20:19:30.000Z',odds:[{selection:'over',line:2.5,price:1.9}]}];
  input.bookmakers.SingBet=[{name:'TOTAL GOALS',period:'live',updatedAt:'2026-07-15T20:19:30.000Z',odds:[{selection:'over',line:2.5,price:1.93}]}];
  input.__betproConsensusPrefetch={complete:true,mode:'governed_consensus'};
  const result=verifyRadarCandidates(radar(),input,nowMs);
  assert.equal(result.prefetchedConsensusComplete,true);
  assert.equal(result.prefetchedConsensusMode,'governed_consensus');
  assert.equal(result.prefetchedConsensusQuotes.length,4);
  assert.deepEqual(result.marketIntelligence.consensusBookmakers,['Bet365','Winamax FR','SingBet']);
});

test('advances the best exact verified line while leaving unquoted alternatives visibly pending',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:3.5,price:2.4 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.verifiedMarkets.length,1);
  assert.equal(result.pendingMarkets.length,1);
  assert.equal(result.marketCoverage.completeForPick,true);
  assert.equal(result.marketCoverage.selectedLineReady,true);
  assert.equal(result.marketCoverage.unquotedAlternatives,1);
  assert.equal(result.marketCoverage.blocker,null);
  assert.equal(result.pendingMarkets[0].status,'BET365_LIVE_QUOTE_MISSING');
  assert.equal(result.bestVerifiedMarket.market,'next_goal');
});

test('fails closed when the Bet365 payload is absent',()=>{
  const result=verifyRadarCandidates(radar(),{},nowMs);
  assert.equal(result.verifiedMarkets.length,0);
  assert.equal(result.pendingMarkets.length,2);
  assert.equal(result.bet365Verification.bookmaker,'Bet365');
  assert.equal(result.bet365Verification.allVerified,false);
  assert.equal(result.bet365Verification.selectedLineVerified,false);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
});

// Diagnostic-only: distinguishes LIVE_MARKET_SIGNAL_REQUIRED (radar produced zero candidates,
// nothing to do with the Bet365 payload) from LIVE_MARKET_QUOTES_REQUIRED (candidates existed but
// none matched Bet365), and shows the exact filter (bookmaker/market/selection/line/period) that
// empties the match set, without changing marketCoverage/blocker/bestVerifiedMarket at all.
test('bet365SignalDiagnostics explains a fully verified cycle without altering the existing result',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  const diag=result.bet365SignalDiagnostics;
  assert.equal(diag.recommendedMarketsCount,2);
  assert.equal(diag.expandedCandidatesCount,2);
  assert.equal(diag.finalBlocker,null);
  assert.equal(diag.candidateFilters.length,2);
  assert.ok(diag.candidateFilters.every(entry=>entry.verified===true));
  assert.equal(result.marketCoverage.blocker,null);
  assert.equal(result.verifiedMarkets.length,2);
});

test('bet365SignalDiagnostics pinpoints the exact filter stage that drops a wrong line to LIVE_MARKET_QUOTES_REQUIRED',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:9.5,price:1.91 }],
    next:[]
  }),nowMs);
  const diag=result.bet365SignalDiagnostics;
  assert.equal(diag.finalBlocker,'LIVE_MARKET_QUOTES_REQUIRED');
  const totalsFilter=diag.candidateFilters.find(entry=>entry.requested.market==='total_goals');
  assert.equal(totalsFilter.requested.line,2.5);
  assert.equal(totalsFilter.matchesAfterBookmaker,1);
  assert.equal(totalsFilter.matchesAfterMarket,1);
  assert.equal(totalsFilter.matchesAfterSelection,1);
  assert.equal(totalsFilter.matchesAfterLine,0);
  assert.equal(totalsFilter.matchesAfterPeriod,0);
  assert.equal(totalsFilter.verified,false);
  const nextFilter=diag.candidateFilters.find(entry=>entry.requested.market==='next_goal');
  assert.equal(nextFilter.matchesAfterBookmaker,1,'the one Bet365 quote present is for total_goals, not next_goal');
  assert.equal(nextFilter.matchesAfterMarket,0);
  assert.equal(nextFilter.verified,false);
});

test('bet365SignalDiagnostics shows LIVE_MARKET_SIGNAL_REQUIRED as having zero candidates, unrelated to the payload content',()=>{
  const emptyRadar={ recommendedMarkets:[],marketCoverage:{} };
  const result=verifyRadarCandidates(emptyRadar,payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_SIGNAL_REQUIRED');
  const diag=result.bet365SignalDiagnostics;
  assert.equal(diag.recommendedMarketsCount,0);
  assert.equal(diag.expandedCandidatesCount,0);
  assert.deepEqual(diag.candidateFilters,[]);
  assert.equal(diag.finalBlocker,'LIVE_MARKET_SIGNAL_REQUIRED');
  assert.ok(diag.rawPayload.bet365RowsFresh>0,'the payload itself still carries fresh Bet365 rows; the signal blocker is unrelated to payload content');
});

test('bet365SignalDiagnostics and candidateFilterCascade run synchronously with no network call',()=>{
  const originalFetch=global.fetch;
  global.fetch=()=>{throw new Error('verifyRadarCandidates must never call fetch');};
  try{
    const result=verifyRadarCandidates(radar(),payload({
      totals:[{ selection:'over',line:2.5,price:1.91 }],
      next:[{ selection:'home',price:2.2 }]
    }),nowMs);
    assert.equal(result instanceof Promise,false);
    assert.equal(candidateFilterCascade({market:'total_goals_live',selection:'over',line:2.5},result.prefetchedConsensusQuotes) instanceof Promise,false);
  }finally{ global.fetch=originalFetch; }
});

test('discards a verified quote when the model probability is missing but keeps another eligible exact line',()=>{
  const input=radar();
  delete input.recommendedMarkets[0].modelProbability;
  const result=verifyRadarCandidates(input,payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.discardedVerifiedMarkets.length,1);
  assert.ok(result.discardedVerifiedMarkets[0].rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED'));
  assert.equal(result.marketCoverage.completeForPick,true);
  assert.equal(result.bestVerifiedMarket.market,'next_goal');
});
