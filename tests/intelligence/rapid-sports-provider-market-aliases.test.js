import test from 'node:test';
import assert from 'node:assert/strict';
import {marketFeatures} from '../../src/intelligence/rapid-sports-history-warehouse.js';
import {compatibleSetHandicapLine,marketKind,outcomeFor,evidenceFor} from '../../src/intelligence/rapid-sports-derived-market-evidence.js';

test('provider Spread preserves opposite handicap lines for HOME and AWAY',()=>{
  const rows=marketFeatures({markets:[{name:'Spread',odds:[{hdp:-1.5,home:2.35,away:1.58}]}]});
  assert.deepEqual(rows.map(r=>({selection:r.selection,line:r.line,odds:r.odds})),[
    {selection:'HOME',line:-1.5,odds:2.35},
    {selection:'AWAY',line:1.5,odds:1.58}
  ]);
});

test('official esports Spread/Totals aliases map only for verified map-series formats',()=>{
  const cs2={sport:'esports',format:'CS2'};
  assert.equal(marketKind({marketName:'Spread',selection:'HOME',line:-1.5},cs2).kind,'MAP_HANDICAP');
  assert.equal(marketKind({marketName:'Totals',selection:'Over 2.5',line:2.5},cs2).kind,'TOTAL_MAPS');
  assert.equal(marketKind({marketName:'Totals',selection:'Over 4.5',line:4.5},{sport:'esports',format:'EA_FC_QUICK'}),null);
});

test('table-tennis generic Spread only becomes set handicap for conservative half-set lines',()=>{
  const tt={sport:'table_tennis',format:'SETKA_CUP'};
  assert.equal(compatibleSetHandicapLine(-1.5),true);
  assert.equal(compatibleSetHandicapLine(2.5),true);
  assert.equal(compatibleSetHandicapLine(-6.5),false);
  assert.equal(compatibleSetHandicapLine(-2),false);
  assert.equal(marketKind({marketName:'Spread',selection:'HOME',line:-1.5},tt).kind,'SET_HANDICAP');
  const ambiguous={marketName:'Spread',selection:'HOME',line:-6.5};
  assert.equal(marketKind(ambiguous,tt).kind,'POINT_HANDICAP_OBSERVED_ONLY');
  assert.equal(outcomeFor({score:{home:3,away:1}},tt,ambiguous),null);
  assert.deepEqual(evidenceFor([{score:{home:3,away:1}}],tt,ambiguous,{}),[]);
});

test('table-tennis Totals settles only from explicit point history',()=>{
  const tt={sport:'table_tennis',format:'SETKA_CUP'};
  const total={marketName:'Totals',selection:'Under 74.5',line:74.5};
  assert.equal(marketKind(total,tt).kind,'TOTAL_POINTS');
  assert.equal(outcomeFor({score:{home:3,away:1}},tt,total),null,'set score alone must never stand in for total points');
  assert.equal(outcomeFor({score:{home:3,away:1},pointHistory:{totalPoints:74}},tt,total),true);
  assert.equal(outcomeFor({score:{home:3,away:1},pointHistory:{totalPoints:75}},tt,total),false);
});
