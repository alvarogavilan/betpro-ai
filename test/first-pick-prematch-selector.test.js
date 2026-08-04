import test from 'node:test';
import assert from 'node:assert/strict';
import {selectWatcherPrematchPick} from '../scripts/first-pick-prematch-selector.mjs';
import {buildShadowLedgerRequest} from '../scripts/first-pick-watch-normalize.mjs';

const now='2026-07-18T10:00:00.000Z';
const evidence={
  historical:{sampleSize:20,recentSample:{homeMatches:10,awayMatches:10}},
  sporting:{recentForm:'estable'},
  market:{bookmakers:8},
  marketSpecific:{metric:'market-specific'}
};
const committee={approved:true,thesis:'Tesis deportiva suficientemente desarrollada y específica para el mercado seleccionado.',risks:['varianza']};
const common={fixtureId:'fixture-1',homeTeam:'Local',awayTeam:'Visitante',kickoffAt:'2026-07-18T18:00:00.000Z',observedAt:now,live:false,bet365Verified:true,evidence,sportsThesis:'La lectura deportiva combina forma reciente, contexto competitivo y señales específicas del mercado exacto sin convertir la ventaja estimada en una certeza.',historicalContext:evidence.historical,sportingAnalysis:evidence.sporting,marketAnalysis:evidence.market,committee};

test('watcher chooses stronger non-1X2 market after comparing the governed market universe',()=>{
  const readiness={ready:true,bestPick:{...common,market:'match_winner',selection:'away',odds:2.25,modelProbability:0.48},prematchMarketCandidates:[
    {...common,marketFamily:'match_winner',market:'match_winner',selection:'away',bet365Odds:2.25,modelProbability:0.48},
    {...common,marketFamily:'totals',market:'totals',selection:'over',line:2.5,bet365Odds:2.02,modelProbability:0.58},
    {...common,marketFamily:'both_teams_to_score',market:'both_teams_to_score',selection:'yes',bet365Odds:2,modelProbability:0.54}
  ]};
  const selected=selectWatcherPrematchPick(readiness,now);
  assert.equal(selected.usedMultimarket,true);
  assert.equal(selected.pick.market,'totals');
  assert.equal(selected.pick.line,2.5);
  assert.equal(selected.selection.marketFamiliesCompared.length,3);

  const result=buildShadowLedgerRequest(readiness,now);
  assert.equal(result.ready,false);
  assert.equal(result.diagnostic.prematchMultimarketSelection.selected.marketFamily,'totals');
  assert.equal(result.diagnostic.prematchMultimarketSelection.selected.line,2.5);
});

test('watcher fails closed when supplied multimarket candidates lack exact evidence',()=>{
  const incomplete={sporting:evidence.sporting,historical:evidence.historical};
  const incompleteCommon={...common,evidence:incomplete,historicalContext:incomplete.historical,sportingAnalysis:incomplete.sporting,marketAnalysis:null};
  const readiness={ready:true,bestPick:{...incompleteCommon,market:'match_winner',selection:'home',odds:2},prematchMarketCandidates:[
    {...incompleteCommon,marketFamily:'corners',market:'corners',selection:'over',line:9.5,bet365Odds:2,modelProbability:0.57},
    {...incompleteCommon,marketFamily:'totals',market:'totals',selection:'over',line:2.5,bet365Odds:2,modelProbability:0.57},
    {...incompleteCommon,marketFamily:'both_teams_to_score',market:'both_teams_to_score',selection:'yes',bet365Odds:2,modelProbability:0.57}
  ]};
  const selected=selectWatcherPrematchPick(readiness,now);
  assert.equal(selected.pick,null);
  assert.equal(selected.selection.ok,false);
  assert.ok(selected.selection.rejected.every(candidate=>candidate.rejectionReasons.includes('MARKET_EVIDENCE_REQUIRED')));
  assert.ok(selected.selection.rejected.every(candidate=>candidate.rejectionReasons.includes('MARKET_SPECIFIC_EVIDENCE_REQUIRED')));

  const result=buildShadowLedgerRequest(readiness,now);
  assert.equal(result.ready,false);
  assert.equal(result.diagnostic.prematchMultimarketSelection.ok,false);
});

test('legacy single-market bestPick fails closed until a governed market comparison exists',()=>{
  const legacy={...common,market:'match_winner',selection:'home',odds:2.1,modelProbability:0.52,bet365Verified:true};
  const selected=selectWatcherPrematchPick({ready:true,bestPick:legacy},now);
  assert.equal(selected.usedMultimarket,false);
  assert.equal(selected.pick,null);
  assert.ok(selected.blockers.includes('PREMATCH_MARKET_COMPARISON_REQUIRED'));
});
