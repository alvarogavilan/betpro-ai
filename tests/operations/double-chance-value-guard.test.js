const test=require('node:test');
const assert=require('node:assert/strict');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

function quote(bookmaker,selection,odd){return{bookmaker,market:'double_chance',family:'double_chance',period:'full_match',selection,decimalOdd:odd,timestamp:new Date().toISOString()};}

test('double chance is never auto-valued through mutually exclusive overround normalization',()=>{
  const event={id:'dc-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds:[
    quote('Bet365','home_or_draw',1.8),quote('Bet365','away_or_draw',1.9),quote('Bet365','home_or_away',1.4),
    quote('Book A','home_or_draw',1.78),quote('Book A','away_or_draw',1.92),quote('Book A','home_or_away',1.42),
    quote('Book B','home_or_draw',1.82),quote('Book B','away_or_draw',1.88),quote('Book B','home_or_away',1.41)
  ]};
  const summary=analysis.summarizeMarketAnalysis([event]);
  assert.equal(summary.opportunities.some(item=>item.family==='double_chance'),false);
});
