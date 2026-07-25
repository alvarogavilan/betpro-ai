const test=require('node:test');
const assert=require('node:assert/strict');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

const timestamp=new Date().toISOString();
function quote(bookmaker,family,selection,decimalOdd,line=null){return{bookmaker,market:family,family,period:'full_match',selection,decimalOdd,timestamp,...(line===null?{}:{line})};}

test('double chance preserves probability mass two instead of treating overlapping outcomes as 1X2',()=>{
  const selections=[['home_or_draw',1.35],['away_or_draw',1.62],['home_or_away',1.25]],books=['Bet365','Unibet','William Hill'];
  const event={id:'dc-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds:books.flatMap((book,index)=>selections.map(([selection,odd])=>quote(book,'double_chance',selection,odd+index*0.01)))};
  const summary=analysis.summarizeMarketAnalysis([event]),rows=summary.opportunities.filter(item=>item.family==='double_chance');
  assert.equal(analysis.probabilityMass({family:'double_chance'}),2);
  assert.equal(rows.length,3);
  const probabilitySum=rows.reduce((sum,row)=>sum+row.modelProbability,0);
  assert.ok(probabilitySum>1.95&&probabilitySum<2.05);
  assert.equal(summary.exactConsensusCoverage.identitiesWithThreeCompleteBookmakers,1);
  assert.equal(summary.exactConsensusCoverage.byFamily.double_chance.withThreeCompleteBookmakers,1);
});

test('coverage is counted per exact family period line and never borrowed from another market',()=>{
  const event={id:'coverage-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds:[
    ...['Bet365','Unibet','William Hill'].flatMap(book=>[quote(book,'match_winner','home',2),quote(book,'match_winner','draw',3.4),quote(book,'match_winner','away',3.7)]),
    quote('Bet365','total_corners','over',1.9,9.5),quote('Bet365','total_corners','under',1.9,9.5)
  ]};
  const coverage=analysis.exactConsensusCoverage([event]);
  assert.equal(coverage.autoEligibleIdentities,2);
  assert.equal(coverage.identitiesWithThreeCompleteBookmakers,1);
  assert.equal(coverage.identitiesMissingTwoPeers,1);
  assert.equal(coverage.byFamily.total_corners.missingTwoPeers,1);
});
