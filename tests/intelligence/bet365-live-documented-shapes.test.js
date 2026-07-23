const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/intelligence/bet365-live-quote-normalizer.js');

const now='2026-07-23T10:00:00.000Z';

function payload(updatedAt=now){return{
  id:123456,
  updatedAt,
  bookmakers:{
    Bet365:[
      {name:'Totals',period:'LIVE',odds:[{max:2.5,over:'1.90',under:'1.90'}]},
      {name:'Spread',period:'LIVE',odds:[{hdp:-0.5,home:'1.95',away:'1.85'}]}
    ]
  }
};}

test('normalizes official Totals and Spread response shapes with exact lines',()=>{
  const quotes=normalizer.normalizeBet365LiveQuotes(payload(),Date.parse(now));
  assert.equal(quotes.length,4);
  assert.ok(quotes.some(quote=>quote.market==='total_goals'&&quote.selection==='over'&&quote.line===2.5&&quote.decimalOdd===1.9));
  assert.ok(quotes.some(quote=>quote.market==='total_goals'&&quote.selection==='under'&&quote.line===2.5&&quote.decimalOdd===1.9));
  assert.ok(quotes.some(quote=>quote.market==='asian_handicap'&&quote.selection==='home'&&quote.line===-0.5&&quote.decimalOdd===1.95));
  assert.ok(quotes.some(quote=>quote.market==='asian_handicap'&&quote.selection==='away'&&quote.line===-0.5&&quote.decimalOdd===1.85));
});

test('verifies Bet365 candidates against the documented exact line and period',()=>{
  const quotes=normalizer.normalizeBet365LiveQuotes(payload(),Date.parse(now));
  const total=normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:2.5,period:'live'},quotes);
  const spread=normalizer.verifyBet365LiveCandidate({market:'asian_handicap_live',selection:'home',line:-0.5,period:'live'},quotes);
  assert.equal(total.verified,true);
  assert.equal(spread.verified,true);
  assert.equal(normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:3.5,period:'live'},quotes).verified,false);
});

test('remains fail-closed when the provider gives no usable quote timestamp',()=>{
  const withoutTimestamp=payload(null);
  delete withoutTimestamp.updatedAt;
  assert.deepEqual(normalizer.normalizeBet365LiveQuotes(withoutTimestamp,Date.parse(now)),[]);
});
