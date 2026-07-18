import test from 'node:test';
import assert from 'node:assert/strict';
import {selectBestPrematchMarket,validatePrematchMarketCandidate} from '../src/markets/prematch-multimarket-selector.js';

const base={competition:'Super League · Primera División',kickoffAt:'2026-07-18T20:00:00.000Z',observedAt:'2026-07-18T10:00:00.000Z',live:false,bet365Verified:true,committeeApproved:true,evidence:{historical:{recentSample:{homeMatches:10,awayMatches:10},sampleSize:24},sporting:{ok:true},market:{ok:true},marketSpecific:{ok:true},statistical:{ok:true},player:{ok:true}},sampleQuality:0.8,marketFreshness:0.9,riskPenalty:0.15};

test('requires probability, competition and exact line',()=>{
  const missingProbability=validatePrematchMarketCandidate({...base,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:1.9});
  assert.ok(missingProbability.blockers.includes('MODEL_PROBABILITY_REQUIRED'));
  const missingLine=validatePrematchMarketCandidate({...base,marketFamily:'corners',selection:'over',bet365Odds:2,modelProbability:0.55});
  assert.ok(missingLine.blockers.includes('EXACT_LINE_REQUIRED'));
  const missingCompetition=validatePrematchMarketCandidate({...base,competition:'',marketFamily:'btts',selection:'yes',bet365Odds:2,modelProbability:0.56});
  assert.ok(missingCompetition.blockers.includes('COMPETITION_REQUIRED'));
});

test('rejects shallow historical samples like five matches per team',()=>{
  const result=validatePrematchMarketCandidate({...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.625,modelProbability:0.45,evidence:{...base.evidence,historical:{recentSample:{homeMatches:5,awayMatches:5},sampleSize:10,headToHead:{matches:1}}}});
  assert.ok(result.blockers.includes('HOME_RECENT_SAMPLE_TOO_SMALL'));
  assert.ok(result.blockers.includes('AWAY_RECENT_SAMPLE_TOO_SMALL'));
  assert.ok(result.blockers.includes('HISTORICAL_SAMPLE_TOO_SMALL'));
});

test('selects stronger totals value over weaker match winner',()=>{
  const result=selectBestPrematchMarket([
    {...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.25,modelProbability:0.49},
    {...base,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:2.02,modelProbability:0.58}
  ]);
  assert.equal(result.selected.marketFamily,'totals');
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(result.safety.automaticPublication,false);
});

test('requires material edge and expected value, not merely positive values',()=>{
  const result=selectBestPrematchMarket([{...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.625,modelProbability:0.39}]);
  assert.equal(result.ok,false);
  assert.ok(result.rejected[0].rejectionReasons.includes('MINIMUM_EDGE_REQUIRED'));
  assert.ok(result.rejected[0].rejectionReasons.includes('MINIMUM_EXPECTED_VALUE_REQUIRED'));
});

test('supports governed non-1X2 market families',()=>{
  for(const marketFamily of ['btts','draw_no_bet','double_chance','asian_handicap','team_totals','corners','cards','shots','player_props']){
    const needsLine=['asian_handicap','team_totals','corners','cards','shots','player_props'].includes(marketFamily);
    const result=validatePrematchMarketCandidate({...base,marketFamily,selection:'candidate',...(needsLine?{line:1.5}:{}),bet365Odds:2,modelProbability:0.56});
    assert.equal(result.ok,true,marketFamily);
  }
});

test('keeps Bet365, committee and 24-hour gates',()=>{
  const late=validatePrematchMarketCandidate({...base,kickoffAt:'2026-07-20T20:00:00.000Z',marketFamily:'btts',selection:'yes',bet365Odds:1.95,modelProbability:0.56});
  assert.ok(late.blockers.includes('PREMATCH_WINDOW_24H_REQUIRED'));
  const unverified=validatePrematchMarketCandidate({...base,bet365Verified:false,marketFamily:'btts',selection:'yes',bet365Odds:1.95,modelProbability:0.56});
  assert.ok(unverified.blockers.includes('BET365_VERIFICATION_REQUIRED'));
  const noCommittee=validatePrematchMarketCandidate({...base,committeeApproved:false,marketFamily:'btts',selection:'yes',bet365Odds:1.95,modelProbability:0.56});
  assert.ok(noCommittee.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'));
});