const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../../src/ingestion/bet365-market-normalizer.js');
const taxonomy=require('../../src/ingestion/prematch-market-taxonomy.js');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

// Regression coverage for the bug fixed in PR #706: teamFrom() derives `team`
// from the selection label itself ("Home"/"Away"), and marketIdentity() used
// to fold that into the identity for every family, not just TEAM_REQUIRED_FAMILIES.
// That fragmented any 3-way (or 2-way) market whose selections read like a side
// into disjoint per-selection identities, so completeBookmakers()/
// consensusOpportunities() could never see two peers next to Bet365.
//
// Every prior test in this area (comprehensive-prematch-market-analysis.test.js,
// exact-market-consensus-coverage.test.js, api-football-prematch-peer-fallback
// before this fix) builds already-canonical quote objects by hand, bypassing
// normalizeBet365MarketRows()/teamFrom() entirely. These tests instead push raw,
// realistic bookmaker market rows through the real normalizer for every affected
// family, so a regression here fails a test again instead of only surfacing in
// production telemetry.

const timestamp=new Date().toISOString();

function bet365StyleBook(bookmaker,marketName,rows,extra={}){
  return normalizer.normalizeBet365MarketRows(
    [{name:marketName,updatedAt:timestamp,...extra,odds:rows}],
    {bookmaker,timestamp}
  );
}

function threeBookmakerOdds(marketName,rows,extra={}){
  return ['Bet365','Unibet','William Hill'].flatMap(bookmaker=>bet365StyleBook(bookmaker,marketName,rows,extra));
}

function assertSingleIdentityPerSelection(odds,expectedSelections){
  const bySelection=new Map();
  for(const quote of odds){
    if(!bySelection.has(quote.selection))bySelection.set(quote.selection,new Set());
    bySelection.get(quote.selection).add(taxonomy.marketIdentity(quote));
  }
  for(const selection of expectedSelections){
    const identities=bySelection.get(selection);
    assert.ok(identities,`expected quotes for selection ${selection}`);
    assert.equal(identities.size,1,`selection ${selection} was fragmented into multiple identities: ${[...identities].join(', ')}`);
  }
  const identityAcrossSelections=new Set(expectedSelections.flatMap(selection=>[...bySelection.get(selection)]));
  assert.equal(identityAcrossSelections.size,1,'all selections of the same 3-way/2-way market must share one identity');
}

test('European Handicap: three real bookmakers are recognized as one complete identity, not fragmented by team', ()=>{
  const odds=threeBookmakerOdds('3 Way Handicap',[
    {selection:'Home',odd:'1.90'},{selection:'Draw',odd:'3.60'},{selection:'Away',odd:'4.20'}
  ],{line:-1});
  assert.equal(odds[0].family,'european_handicap');
  assertSingleIdentityPerSelection(odds,['home','draw','away']);
  const event={id:'eh-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds};
  const coverage=analysis.exactConsensusCoverage([event]);
  assert.equal(coverage.byFamily.european_handicap.withThreeCompleteBookmakers,1);
  const summary=analysis.summarizeMarketAnalysis([event]);
  assert.ok(summary.opportunities.some(item=>item.family==='european_handicap'),'a european_handicap consensus opportunity must be produced with real 3-bookmaker data');
});

test('Draw No Bet: two real bookmakers are recognized as one complete identity, not fragmented by team', ()=>{
  const odds=threeBookmakerOdds('Draw No Bet',[
    {selection:'Home',odd:'1.75'},{selection:'Away',odd:'2.05'}
  ]);
  assert.equal(odds[0].family,'draw_no_bet');
  assertSingleIdentityPerSelection(odds,['home','away']);
  const event={id:'dnb-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds};
  const coverage=analysis.exactConsensusCoverage([event]);
  assert.equal(coverage.byFamily.draw_no_bet.withThreeCompleteBookmakers,1);
});

test('Most Corners (corner_winner): three real bookmakers are recognized as one complete identity, not fragmented by team', ()=>{
  const odds=threeBookmakerOdds('Most Corners',[
    {selection:'Home',odd:'2.10'},{selection:'Draw',odd:'3.00'},{selection:'Away',odd:'3.20'}
  ]);
  assert.equal(odds[0].family,'corner_winner');
  assertSingleIdentityPerSelection(odds,['home','draw','away']);
  const event={id:'cw-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds};
  const coverage=analysis.exactConsensusCoverage([event]);
  assert.equal(coverage.byFamily.corner_winner.withThreeCompleteBookmakers,1);
});

test('Most Cards (card_winner): three real bookmakers are recognized as one complete identity, not fragmented by team', ()=>{
  const odds=threeBookmakerOdds('Most Cards',[
    {selection:'Home',odd:'2.05'},{selection:'Draw',odd:'3.10'},{selection:'Away',odd:'3.30'}
  ]);
  assert.equal(odds[0].family,'card_winner');
  assertSingleIdentityPerSelection(odds,['home','draw','away']);
  const event={id:'cd-1',competition:'Test',startsAt:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds};
  const coverage=analysis.exactConsensusCoverage([event]);
  assert.equal(coverage.byFamily.card_winner.withThreeCompleteBookmakers,1);
});

test('team_total_goals keeps its genuine per-team identity split (not a regression of the fix)', ()=>{
  const homeOdds=threeBookmakerOdds('Team Total Goals Home',[{selection:'Over',odd:'1.85',team:'Home'}],{line:1.5});
  const awayOdds=threeBookmakerOdds('Team Total Goals Away',[{selection:'Over',odd:'1.95',team:'Away'}],{line:1.5});
  assert.equal(homeOdds[0].family,'team_total_goals');
  assert.equal(homeOdds[0].team,'home');
  assert.equal(awayOdds[0].team,'away');
  assert.notEqual(taxonomy.marketIdentity(homeOdds[0]),taxonomy.marketIdentity(awayOdds[0]),'home and away team_total_goals must remain distinct identities');
});
