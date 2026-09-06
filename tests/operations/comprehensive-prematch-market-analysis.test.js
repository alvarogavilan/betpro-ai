const test=require('node:test');
const assert=require('node:assert/strict');
const taxonomy=require('../../src/ingestion/prematch-market-taxonomy.js');
const normalizer=require('../../src/ingestion/bet365-market-normalizer.js');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

function q(bookmaker,market,period,selection,odd,line,extra={}){return{bookmaker,market,family:market,period,selection,decimalOdd:odd,timestamp:'2026-07-24T12:00:00.000Z',...(line===null?{}:{line}),...extra};}

test('normalizer preserves first-half goal, corner, card and handicap lines',()=>{
  const rows=normalizer.normalizeBet365MarketRows([
    {name:'First Half Total Goals',updatedAt:'2026-07-24T12:00:00.000Z',odds:[{selection:'Over 1.5',odd:2.05},{selection:'Under 1.5',odd:1.75}]},
    {name:'Asian Handicap',updatedAt:'2026-07-24T12:00:00.000Z',odds:[{selection:'Home -0.5',odd:1.9},{selection:'Away +0.5',odd:1.9}]},
    {name:'Total Corners',updatedAt:'2026-07-24T12:00:00.000Z',odds:[{selection:'Over 9.5',odd:1.95},{selection:'Under 9.5',odd:1.85}]},
    {name:'Total Cards',updatedAt:'2026-07-24T12:00:00.000Z',odds:[{selection:'Over 4.5',odd:2.0},{selection:'Under 4.5',odd:1.8}]}
  ],{bookmaker:'Bet365'});
  assert.ok(rows.some(row=>row.family==='total_goals'&&row.period==='first_half'&&row.line===1.5));
  assert.ok(rows.some(row=>row.family==='asian_handicap'&&row.selection==='home'&&row.line===-0.5));
  assert.ok(rows.some(row=>row.family==='asian_handicap'&&row.selection==='away'&&row.line===0.5));
  assert.ok(rows.some(row=>row.family==='total_corners'&&row.line===9.5));
  assert.ok(rows.some(row=>row.family==='total_cards'&&row.line===4.5));
});

test('market identity never mixes period, line, team or player',()=>{
  assert.notEqual(taxonomy.marketIdentity(q('A','total_goals','full_match','over',2,2.5)),taxonomy.marketIdentity(q('A','total_goals','first_half','over',2,2.5)));
  assert.notEqual(taxonomy.marketIdentity(q('A','total_goals','full_match','over',2,2.5)),taxonomy.marketIdentity(q('A','total_goals','full_match','over',2,3.5)));
  assert.notEqual(taxonomy.marketIdentity(q('A','team_total_goals','full_match','over',2,1.5,{team:'home'})),taxonomy.marketIdentity(q('A','team_total_goals','full_match','over',2,1.5,{team:'away'})));
});

test('home minus and away plus are the same two-way handicap identity',()=>{
  const home=q('A','asian_handicap','full_match','home',1.9,-0.5),away=q('A','asian_handicap','full_match','away',1.9,0.5);
  assert.equal(taxonomy.marketIdentity(home),taxonomy.marketIdentity(away));
  assert.deepEqual(taxonomy.requiredSelectionsForMarket(home),['home','away']);
});

test('three-bookmaker exact-line consensus produces value while mismatched lines do not',()=>{
  const event={id:'e1',competition:'Test',startsAt:'2026-07-24T18:00:00.000Z',homeTeam:'Home',awayTeam:'Away',odds:[
    q('Bet365','total_goals','first_half','over',2.2,1.5),q('Bet365','total_goals','first_half','under',1.7,1.5),
    q('Book A','total_goals','first_half','over',2.0,1.5),q('Book A','total_goals','first_half','under',1.8,1.5),
    q('Book B','total_goals','first_half','over',2.05,1.5),q('Book B','total_goals','first_half','under',1.75,1.5),
    q('Book C','total_goals','first_half','over',1.9,2.5),q('Book C','total_goals','first_half','under',1.9,2.5)
  ]};
  const summary=analysis.summarizeMarketAnalysis([event]);
  assert.equal(summary.eventsAnalyzed,1);
  assert.ok(summary.families.total_goals);
  assert.ok(summary.opportunities.some(item=>item.period==='first_half'&&item.line===1.5&&item.selection==='over'));
  assert.equal(summary.opportunities.some(item=>item.line===2.5),false);
});

test('player props and correct score are analyzed but never auto-published',()=>{
  assert.equal(taxonomy.analyzedMarketQuote({market:'player_shots',line:2.5,player:'A'}),true);
  assert.equal(taxonomy.autoEligibleMarketQuote({market:'player_shots',period:'full_match',line:2.5,player:'A'}),false);
  assert.equal(taxonomy.analyzedMarketQuote({market:'correct_score'}),true);
  assert.equal(taxonomy.autoEligibleMarketQuote({market:'correct_score',period:'full_match'}),false);
});

test('full Bet365 payload analysis preserves team cards and clean sheet team identity from event context',()=>{
  const nowMs=Date.parse('2026-09-06T21:00:00.000Z');
  const payload={
    id:'bot-1',home:'Botafogo',away:'Palmeiras',updatedAt:'2026-09-06T20:59:30.000Z',
    bookmakers:{Bet365:[
      {name:'Botafogo Cards',updatedAt:'2026-09-06T20:59:30.000Z',odds:[{selection:'Over 2.5',odds:'1.72'},{selection:'Under 2.5',odds:'2.00'}]},
      {name:'Botafogo Clean Sheet',updatedAt:'2026-09-06T20:59:30.000Z',odds:[{selection:'Yes',odds:'2.80'},{selection:'No',odds:'1.40'}]}
    ]}
  };
  const rows=analysis.normalizePayloadAllMarkets(payload,nowMs);
  assert.ok(rows.some(q=>q.family==='team_cards'&&q.team==='home'&&q.selection==='under'&&q.line===2.5&&q.decimalOdd===2));
  assert.ok(rows.some(q=>q.family==='clean_sheet'&&q.team==='home'&&q.selection==='yes'&&q.decimalOdd===2.8));
});
