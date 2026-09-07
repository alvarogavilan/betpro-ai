const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/ingestion/bet365-market-normalizer.js');

function market(name,odds=[{selection:'Over',decimalOdd:1.9,line:9.5},{selection:'Under',decimalOdd:1.9,line:9.5}]){return{name,odds};}

test('real observed Corners Totals aliases normalize as total_corners',()=>{
  const rows=normalizer.normalizeBet365MarketRows([market('Corners Totals')],{timestamp:'2026-09-07T07:35:00Z'});
  assert.equal(rows.length,2);
  assert.ok(rows.every(row=>row.family==='total_corners'&&row.period==='full_match'&&row.line===9.5));
});

test('real observed Corners Totals HT preserves first-half period',()=>{
  const rows=normalizer.normalizeBet365MarketRows([market('Corners Totals HT')]);
  assert.equal(rows.length,2);
  assert.ok(rows.every(row=>row.family==='total_corners'&&row.period==='first_half'));
});

test('real observed corner spread aliases cannot fall into football asian_handicap',()=>{
  for(const name of ['Corners Spread','Corner Handicap']){
    const rows=normalizer.normalizeBet365MarketRows([market(name,[{selection:'Home',decimalOdd:1.9,line:-1.5},{selection:'Away',decimalOdd:1.9,line:1.5}])]);
    assert.equal(rows.length,2,name);
    assert.ok(rows.every(row=>row.family==='asian_corners'),name);
  }
});

test('real observed ML HT and ML 2H normalize as period-specific match winner',()=>{
  for(const [name,period] of [['ML HT','first_half'],['ML 2H','second_half']]){
    const rows=normalizer.normalizeBet365MarketRows([market(name,[{selection:'Home',decimalOdd:2},{selection:'Draw',decimalOdd:3},{selection:'Away',decimalOdd:4}])]);
    assert.equal(rows.length,3,name);
    assert.ok(rows.every(row=>row.family==='match_winner'&&row.period===period),name);
  }
});

test('ambiguous raw labels remain fail-closed',()=>{
  for(const name of ['Specials','Multicorners','Corners 2-Way','Time of First Corner']){
    assert.equal(normalizer.normalizeBet365MarketRows([market(name)]).length,0,name);
  }
});
