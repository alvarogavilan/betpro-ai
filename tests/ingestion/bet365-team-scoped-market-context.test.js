const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/ingestion/bet365-market-normalizer.js');

const context={homeTeam:'Sevilla FC',awayTeam:'Valencia CF'};
const at='2026-09-11T20:00:00.000Z';
function market(name,line=2.5){return{name,updatedAt:at,odds:[{selection:`Over ${line}`,odd:'1.80'},{selection:`Under ${line}`,odd:'2.00'}]};}

test('named-team cards/corners/shots/total-goals are not collapsed into match-wide families',()=>{
  const quotes=normalizer.normalizeBet365MarketRows([
    market('Sevilla FC Cards',2.5),
    market('Valencia CF Corners',4.5),
    market('Sevilla FC Shots on Target',4.5),
    market('Valencia CF Shots',11.5),
    market('Sevilla FC Total Goals',1.5)
  ],{bookmaker:'Bet365',timestamp:at,context});
  const find=(family,team,line)=>quotes.find(q=>q.family===family&&q.team===team&&q.line===line&&q.selection==='under');
  assert.ok(find('team_cards','home',2.5));
  assert.ok(find('team_corners','away',4.5));
  assert.ok(find('team_shots_on_target','home',4.5));
  assert.ok(find('team_shots','away',11.5));
  assert.ok(find('team_total_goals','home',1.5));
  assert.equal(quotes.some(q=>q.family==='shots_on_target'&&q.team===null),false);
});

test('named team clean-sheet keeps team dimension while generic totals stay match-wide',()=>{
  const quotes=normalizer.normalizeBet365MarketRows([
    {name:'Sevilla FC Clean Sheet',updatedAt:at,odds:[{selection:'Yes',odd:'2.80'},{selection:'No',odd:'1.40'}]},
    market('Total Corners',9.5),
    market('Total Cards',5.5)
  ],{bookmaker:'Bet365',timestamp:at,context});
  assert.ok(quotes.some(q=>q.family==='clean_sheet'&&q.team==='home'&&q.selection==='yes'));
  assert.ok(quotes.some(q=>q.family==='total_corners'&&q.team===undefined&&q.line===9.5));
  assert.ok(quotes.some(q=>q.family==='total_cards'&&q.team===undefined&&q.line===5.5));
});

test('a market containing an unrelated club name is never assigned to either fixture team',()=>{
  const quotes=normalizer.normalizeBet365MarketRows([market('Real Madrid Cards',2.5)],{bookmaker:'Bet365',timestamp:at,context});
  assert.equal(quotes.some(q=>q.family==='team_cards'),false);
});
