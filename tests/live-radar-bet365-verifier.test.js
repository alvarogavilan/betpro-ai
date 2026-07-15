const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyRadarCandidates } = require('../src/intelligence/live-radar-bet365-verifier');

const nowMs = Date.parse('2026-07-15T20:20:00.000Z');

function radar() {
  return {
    recommendedMarkets: [
      { market:'total_goals_live', selection:'over', line:2.5, status:'PENDING_MARKET_QUOTE', humanReviewRequired:true },
      { market:'next_goal', selection:'home', status:'PENDING_MARKET_QUOTE', humanReviewRequired:true }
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

test('verifies every live radar candidate only with exact fresh Bet365 quotes',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:2.5,price:1.91 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.verifiedMarkets.length,2);
  assert.equal(result.pendingMarkets.length,0);
  assert.equal(result.marketCoverage.completeForPick,true);
  assert.equal(result.marketCoverage.blocker,null);
  assert.equal(result.bet365Verification.allVerified,true);
  assert.ok(result.recommendedMarkets.every(item=>item.bet365Verified));
  assert.ok(result.recommendedMarkets.every(item=>item.humanReviewRequired));
});

test('keeps the radar blocked when one exact Bet365 line is missing',()=>{
  const result=verifyRadarCandidates(radar(),payload({
    totals:[{ selection:'over',line:3.5,price:2.4 }],
    next:[{ selection:'home',price:2.2 }]
  }),nowMs);
  assert.equal(result.verifiedMarkets.length,1);
  assert.equal(result.pendingMarkets.length,1);
  assert.equal(result.marketCoverage.completeForPick,false);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(result.pendingMarkets[0].status,'BET365_LIVE_QUOTE_MISSING');
});

test('fails closed when the Bet365 payload is absent',()=>{
  const result=verifyRadarCandidates(radar(),{},nowMs);
  assert.equal(result.verifiedMarkets.length,0);
  assert.equal(result.pendingMarkets.length,2);
  assert.equal(result.bet365Verification.bookmaker,'Bet365');
  assert.equal(result.bet365Verification.allVerified,false);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
});
