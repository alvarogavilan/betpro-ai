const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/intelligence/bet365-live-quote-normalizer.js');
const verifier=require('../../src/intelligence/live-radar-bet365-verifier.js');

const NOW=Date.parse('2026-09-06T13:20:00.000Z');

// Regression for the real Orgryte IS - Hammarby FF incident: Bet365's actual main live total
// was 3.5, while BetPro surfaced a fabricated 2.5 line at 21.00. Only the exact main Totals row
// is allowed to become a governed candidate; similarly named variants must never collapse into it.
test('LIVE totals use only the exact Bet365 quoted line and never a synthetic score-derived line',()=>{
  const payload={
    updatedAt:'2026-09-06T13:19:50.000Z',
    bookmakers:{Bet365:[
      {name:'Totals',updatedAt:'2026-09-06T13:19:50.000Z',odds:[{hdp:3.5,over:'2.10',under:'1.72'}]},
      {name:'Total Goals Bands',updatedAt:'2026-09-06T13:19:50.000Z',odds:[{hdp:2.5,over:'21.00',under:'1.01'}]}
    ]}
  };
  const quotes=normalizer.normalizeBet365LiveQuotes(payload,NOW);
  assert.deepEqual(quotes.filter(q=>q.market==='total_goals').map(q=>[q.selection,q.line,q.decimalOdd]),[
    ['over',3.5,2.1],['under',3.5,1.72]
  ]);
  const source={market:'total_goals_live',selection:'over',period:'live',evidence:{scoreline:{total:2},minute:58,totalShots:19,shotsOnTarget:5}};
  const candidates=verifier.quoteDrivenCandidates([source],quotes);
  assert.deepEqual(candidates.map(c=>c.line),[3.5]);
  assert.equal(candidates.some(c=>c.line===2.5),false);
});

test('line-bearing LIVE markets fail closed when Bet365 does not provide an exact line',()=>{
  const quote=normalizer.normalizeRow({selection:'over',decimalOdd:1.9},'total_goals','live','2026-09-06T13:19:50.000Z','Bet365',{name:'Totals'});
  assert.equal(quote,null);
  const result=normalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',period:'live'},[]);
  assert.equal(result.verified,false);
  assert.equal(result.status,'BET365_LIVE_EXACT_LINE_REQUIRED');
});

test('documented Totals max is accepted only as the exact main totals line',()=>{
  const quote=normalizer.normalizeRow({selection:'over',decimalOdd:2.05,max:2.5},'total_goals','live','2026-09-06T13:19:50.000Z','Bet365',{name:'Totals'});
  assert.equal(quote.line,2.5);
  assert.equal(quote.sourceMarketLabel,'Totals');
});

test('max on a non-main totals variant can never contaminate the governed totals market',()=>{
  assert.equal(normalizer.canonicalMarket('Total Goals Bands'),null);
  const payload={updatedAt:'2026-09-06T13:19:50.000Z',bookmakers:{Bet365:[
    {name:'Total Goals Bands',odds:[{max:2.5,over:'21.00',under:'1.01'}]}
  ]}};
  assert.deepEqual(normalizer.normalizeBet365LiveQuotes(payload,NOW),[]);
});
