const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyRadarCandidates } = require('../src/intelligence/live-radar-bet365-verifier');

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
