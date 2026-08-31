const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/intelligence/bet365-live-quote-normalizer.js');

const NOW=Date.parse('2026-08-31T10:03:00.000Z');

test('documented Bet365 Goals Over/Under normalizes as an exact full-live total',()=>{
  const payload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'Goals Over/Under',updatedAt:NOW,odds:[{hdp:2.5,over:'1.91',under:'1.89'}]}
  ]}};
  const quotes=normalizer.normalizeBet365LiveQuotes(payload,NOW);
  assert.equal(quotes.length,2);
  assert.ok(quotes.every(quote=>quote.market==='total_goals'));
  assert.ok(quotes.every(quote=>quote.period==='live'));
  assert.ok(quotes.every(quote=>quote.line===2.5));
  const exact=normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:2.5},quotes);
  assert.equal(exact.verified,true);
  assert.equal(exact.quote.bookmaker,'Bet365');
  assert.equal(exact.quote.decimalOdd,1.91);
});

test('Goals Over/Under remains fail-closed on exact line mismatch',()=>{
  const payload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'Goals Over/Under',updatedAt:NOW,odds:[{hdp:2.5,over:'1.91',under:'1.89'}]}
  ]}};
  const quotes=normalizer.normalizeBet365LiveQuotes(payload,NOW);
  const rejected=normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:3.5},quotes);
  assert.equal(rejected.verified,false);
});
