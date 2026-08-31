const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/intelligence/bet365-live-quote-normalizer.js');

const NOW=Date.parse('2026-08-31T10:08:00.000Z');

test('Bet365 no-latency feed is the same hard Bet365 identity, never a peer bookmaker',()=>{
  const payload={timestamp:NOW,bookmakers:{
    'Bet365 (no latency)':[{
      name:'Totals',updatedAt:NOW,odds:[{hdp:2.5,over:'1.95',under:'1.85'}]
    }]
  }};
  const quotes=normalizer.normalizeBet365LiveQuotes(payload,NOW);
  assert.equal(quotes.length,2);
  assert.ok(quotes.every(quote=>quote.bookmaker==='Bet365'));
  assert.ok(quotes.every(quote=>quote.sourceBookmaker==='Bet365 (no latency)'));
  const exact=normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:2.5},quotes);
  assert.equal(exact.verified,true);
  assert.equal(exact.quote.decimalOdd,1.95);
});

test('standard and no-latency Bet365 feeds remain one canonical bookmaker identity',()=>{
  const payload={timestamp:NOW,bookmakers:{
    Bet365:[{name:'Totals',updatedAt:NOW,odds:[{hdp:2.5,over:'1.90',under:'1.90'}]}],
    'Bet365 (no latency)':[ {name:'Totals',updatedAt:NOW,odds:[{hdp:2.5,over:'1.95',under:'1.85'}]} ]
  }};
  const all=normalizer.normalizeLiveQuotes(payload,NOW);
  assert.deepEqual([...new Set(all.map(quote=>quote.bookmaker))],['Bet365']);
  assert.deepEqual(new Set(all.map(quote=>quote.sourceBookmaker)),new Set(['Bet365','Bet365 (no latency)']));
});
