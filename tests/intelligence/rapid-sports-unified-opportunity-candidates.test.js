import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeOpportunityCandidates,exactBlockerCounts} from '../../src/intelligence/rapid-sports-opportunity-orchestrator.js';

function ev(overrides={}){return {sport:'esports',phase:'PREMATCH',eventId:'e1',marketName:'Totals',marketKind:'TOTAL_MAPS',selection:'Over',line:2.5,odds:1.85,fairProbabilityConservative:0.57,ev:0.0545,evidence:{scope:'ESPORTS_GAME_SERIES_PARTICIPANTS_DERIVATIVE',samples:80,evidenceReady:true},...overrides};}

test('derived CS2/LoL-style map totals enter unified exact lane',()=>{
  const rows=mergeOpportunityCandidates([ev()],[]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].marketKind,'TOTAL_MAPS');
});

test('derived TT total points and set handicap enter unified exact lane',()=>{
  const ttTotal=ev({sport:'table_tennis',eventId:'tt1',marketName:'Totals',marketKind:'TOTAL_POINTS',selection:'Over 74.5',line:74.5,evidence:{scope:'TT_FAMILY_PARTICIPANTS_DERIVATIVE',marketKind:'TOTAL_POINTS',samples:90,evidenceReady:true}});
  const ttHandicap=ev({sport:'table_tennis',eventId:'tt2',marketName:'Spread',marketKind:'SET_HANDICAP',selection:'Player A',line:-1.5,home:{name:'Player A'},away:{name:'Player B'},evidence:{scope:'COMPETITION_PARTICIPANTS_DERIVATIVE',marketKind:'SET_HANDICAP',samples:70,evidenceReady:true}});
  const rows=mergeOpportunityCandidates([ttTotal,ttHandicap],[]);
  assert.deepEqual(rows.map(r=>r.eventId).sort(),['tt1','tt2']);
});

test('moneyline is never admitted and duplicate identities prefer derived row',()=>{
  const derived=ev({sourceModel:'DERIVED'}),legacy=ev({sourceModel:'LEGACY'}),moneyline=ev({eventId:'ml',marketName:'Match Winner',marketKind:'MONEYLINE',selection:'Team A'});
  const rows=mergeOpportunityCandidates([derived,moneyline],[legacy]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].sourceModel,'DERIVED');
});

test('exact blocker counts expose first real final-gate failures',()=>{
  const counts=exactBlockerCounts([
    {exactBet365:{blockers:['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND']}},
    {exactBet365:{blockers:['BET365_EXACT_QUOTE_STALE']}},
    {exactBet365:{blockers:['BET365_EXACT_QUOTE_STALE']}}
  ]);
  assert.equal(counts.BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND,1);
  assert.equal(counts.BET365_EXACT_QUOTE_STALE,2);
});
