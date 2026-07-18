import test from 'node:test';
import assert from 'node:assert/strict';
import {selectBestPrematchMarket,validatePrematchMarketCandidate} from '../src/markets/prematch-multimarket-selector.js';
import {rankPrematchMarketCandidates} from '../src/decision/prematch-multimarket-candidate-engine.js';
import {selectWatcherPrematchPick} from '../scripts/first-pick-prematch-selector.mjs';

const observedAt='2026-07-18T10:00:00.000Z';
const kickoffAt='2026-07-18T18:00:00.000Z';
const common={
  kickoffAt,observedAt,live:false,bet365Verified:true,committeeApproved:true,vetoes:[],
  evidence:{sporting:{ok:true},market:{ok:true},marketSpecific:{ok:true}}
};

test('decision compatibility layer and watcher use the same canonical ranking',()=>{
  const candidates=[
    {...common,marketFamily:'match_winner',selection:'away',bet365Odds:2.25,modelProbability:0.48,evidenceQuality:0.65,marketStability:0.7},
    {...common,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:2.05,modelProbability:0.58,evidenceQuality:0.9,marketStability:0.85}
  ];
  const options={observedAt,minMarketFamiliesCompared:2};
  const canonical=selectBestPrematchMarket(candidates,options);
  const compatibility=rankPrematchMarketCandidates(candidates,options);
  assert.equal(canonical.selected.marketFamily,'totals');
  assert.equal(compatibility.selected.marketFamily,'totals');
  assert.equal(compatibility.selected.rankingScore,canonical.selected.rankingScore);

  const watcher=selectWatcherPrematchPick({prematchMarketCandidates:candidates,bestPick:{fixture:{kickoff:kickoffAt}}},observedAt);
  assert.equal(watcher.usedMultimarket,true);
  assert.equal(watcher.pick,null);
  assert.ok(watcher.blockers.includes('PREMATCH_MARKET_COMPARISON_REQUIRED'));
});

test('specialised markets require their own evidence and committee approval',()=>{
  const corners={...common,marketFamily:'corners',selection:'over',line:9.5,bet365Odds:1.95,modelProbability:0.57};
  const missingStatistical=validatePrematchMarketCandidate(corners,{observedAt});
  assert.equal(missingStatistical.ok,false);
  assert.ok(missingStatistical.blockers.includes('STATISTICAL_EVIDENCE_REQUIRED'));

  const vetoed=validatePrematchMarketCandidate({...corners,evidence:{...corners.evidence,statistical:{sample:10}},vetoes:['DATA_CONTRADICTION']},{observedAt});
  assert.equal(vetoed.ok,false);
  assert.ok(vetoed.blockers.includes('ACTIVE_COMMITTEE_VETO'));

  const player=validatePrematchMarketCandidate({...common,marketFamily:'player_props',selection:'player_shots_over',line:1.5,bet365Odds:2.1,modelProbability:0.52},{observedAt});
  assert.ok(player.blockers.includes('PLAYER_SPECIFIC_EVIDENCE_REQUIRED'));
});

test('watcher fails closed and exposes canonical evidence blockers',()=>{
  const result=selectWatcherPrematchPick({
    prematchMarketCandidates:[{...common,marketFamily:'corners',selection:'over',line:9.5,bet365Odds:2.05,modelProbability:0.56}],
    bestPick:{market:'match_winner',selection:'home',odds:2.0}
  },observedAt);
  assert.equal(result.usedMultimarket,true);
  assert.equal(result.pick,null);
  assert.ok(result.blockers.includes('STATISTICAL_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('PREMATCH_MARKET_COMPARISON_REQUIRED'));
  assert.ok(result.selection.discarded[0].reason.includes('STATISTICAL_EVIDENCE_REQUIRED'));
});

test('watcher validates a lone fallback and exposes exact value and comparison blockers',()=>{
  const result=selectWatcherPrematchPick({
    bestPick:{
      fixture:{home:'France',away:'England',kickoff:kickoffAt},
      market:{name:'match_winner',selection:'draw'},
      odds:{referenceBookmaker:'Bet365',referenceBookmakerOdd:4,referenceBookmakerVerified:true},
      modelProbability:0.2363,
      committee:{approved:true,vetoes:[]},
      historicalContext:{sampleSize:20,recentSample:{homeMatches:10,awayMatches:10}},
      sportingAnalysis:{homeForm:{matches:10},awayForm:{matches:10}},
      marketAnalysis:{expectedValuePct:1.61,expectedEdgePct:0.37},
      marketSpecificEvidence:{selection:'draw'}
    }
  },observedAt);
  assert.equal(result.usedMultimarket,false);
  assert.equal(result.pick,null);
  assert.deepEqual(new Set(result.blockers),new Set([
    'PREMATCH_MARKET_COMPARISON_REQUIRED',
    'MINIMUM_EDGE_REQUIRED',
    'MINIMUM_EXPECTED_VALUE_REQUIRED'
  ]));
  assert.ok(result.selection.rejected.some(item=>item.rejectionReasons.includes('MINIMUM_EDGE_REQUIRED')));
  assert.ok(result.selection.rejected.some(item=>item.rejectionReasons.includes('MINIMUM_EXPECTED_VALUE_REQUIRED')));
});