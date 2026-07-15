const test=require('node:test');
const assert=require('node:assert/strict');
const { normalizeBet365LiveQuotes,verifyBet365LiveCandidate,MAX_LIVE_QUOTE_AGE_MS }=require('../src/intelligence/bet365-live-quote-normalizer');

const nowMs=Date.parse('2026-07-15T20:30:00.000Z');

function payload(updatedAt='2026-07-15T20:29:30.000Z'){
  return { updatedAt,bookmakers:{ Bet365:[
    { name:'Next Goal',period:'live',odds:[{ selection:'home',decimalOdd:2.05 }] },
    { name:'Total Goals',period:'full_match',odds:[{ selection:'over',line:2.5,decimalOdd:1.91 },{ selection:'under',line:2.5,decimalOdd:1.95 }] },
    { name:'Total Corners',period:'full_match',odds:[{ selection:'over',line:9.5,decimalOdd:1.88 }] }
  ] } };
}

test('normalizes fresh Bet365 live quotes with exact market, selection and line',()=>{
  const quotes=normalizeBet365LiveQuotes(payload(),nowMs);
  assert.equal(quotes.length,4);
  assert.deepEqual(quotes[0],{ bookmaker:'Bet365',market:'next_goal',period:'live',selection:'home',line:null,timestamp:'2026-07-15T20:29:30.000Z',decimalOdd:2.05 });
  assert.equal(quotes[1].market,'total_goals');
  assert.equal(quotes[1].line,2.5);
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
