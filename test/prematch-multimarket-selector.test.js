import test from 'node:test';
import assert from 'node:assert/strict';
import {selectBestPrematchMarket,validatePrematchMarketCandidate} from '../src/markets/prematch-multimarket-selector.js';

const base={competition:'Super League · Primera División',kickoffAt:'2026-07-18T20:00:00.000Z',observedAt:'2026-07-18T10:00:00.000Z',live:false,bet365Verified:true,committeeApproved:true,evidence:{historical:{recentSample:{homeMatches:10,awayMatches:10},sampleSize:24},sporting:{ok:true},market:{ok:true},marketSpecific:{ok:true},statistical:{ok:true},player:{ok:true}},sampleQuality:0.8,marketFreshness:0.9,riskPenalty:0.15};

test('requires probability and exact line',()=>{
  const missingProbability=validatePrematchMarketCandidate({...base,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:1.9});
  assert.ok(missingProbability.blockers.includes('MODEL_PROBABILITY_REQUIRED'));
  const missingLine=validatePrematchMarketCandidate({...base,marketFamily:'corners',selection:'over',bet365Odds:2,modelProbability:0.55});
  assert.ok(missingLine.blockers.includes('EXACT_LINE_REQUIRED'));
});

test('requires an explicit draw push probability for draw no bet',()=>{
  const result=validatePrematchMarketCandidate({...base,marketFamily:'draw_no_bet',selection:'away',bet365Odds:2.05,modelProbability:0.6});
  assert.ok(result.blockers.includes('PUSH_PROBABILITY_REQUIRED'));
});

test('rejects shallow historical samples like five matches per team',()=>{
  const result=validatePrematchMarketCandidate({...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.625,modelProbability:0.45,evidence:{...base.evidence,historical:{recentSample:{homeMatches:5,awayMatches:5},sampleSize:10,headToHead:{matches:1}}}});
  assert.ok(result.blockers.includes('HOME_RECENT_SAMPLE_TOO_SMALL'));
  assert.ok(result.blockers.includes('AWAY_RECENT_SAMPLE_TOO_SMALL'));
  assert.ok(result.blockers.includes('HISTORICAL_SAMPLE_TOO_SMALL'));
});

test('selects stronger totals value after comparing three real market families',()=>{
  const result=selectBestPrematchMarket([
    {...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.25,modelProbability:0.49},
    {...base,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:2.02,modelProbability:0.58},
    {...base,marketFamily:'btts',selection:'yes',bet365Odds:1.92,modelProbability:0.57}
  ]);
  assert.equal(result.ok,true);
  assert.equal(result.selected.marketFamily,'totals');
  assert.equal(result.comparison.complete,true);
  assert.equal(result.comparison.actualFamilies,3);
  assert.equal(result.selected.fairOdds,1.724);
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(result.safety.automaticPublication,false);
});

test('prefers a protected positive-value result market over a high-variance 1X2 price',()=>{
  const result=selectBestPrematchMarket([
    {...base,riskPenalty:0,marketFamily:'match_winner',selection:'away',bet365Odds:4.4,modelProbability:0.27},
    {...base,riskPenalty:0,marketFamily:'double_chance',selection:'away_or_draw',bet365Odds:1.65,modelProbability:0.7},
    {...base,riskPenalty:0,marketFamily:'draw_no_bet',selection:'away',bet365Odds:2.05,modelProbability:0.6,pushProbability:0.25}
  ]);
  assert.equal(result.ok,true);
  assert.equal(result.selected.marketFamily,'draw_no_bet');
  assert.equal(result.selected.pushProbability,0.25);
  assert.equal(result.selected.lossProbability,0.3);
  assert.equal(result.selected.expectedValue,0.1725);
  const highOdds=result.discarded.find(item=>item.market==='match_winner');
  assert.equal(highOdds.odds,4.4);
  assert.equal(highOdds.lossProbability,0.73);
  assert.equal(highOdds.reason,'LOWER_RISK_ADJUSTED_VALUE');
  assert.ok(result.selected.riskPenalty<highOdds.riskPenalty);
});

test('blocks a lone 1X2 candidate instead of pretending alternatives were compared',()=>{
  const result=selectBestPrematchMarket([{...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.875,modelProbability:0.42}]);
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['PREMATCH_MARKET_COMPARISON_REQUIRED']);
  assert.equal(result.comparison.actualFamilies,1);
  assert.equal(result.selected,null);
});

test('requires material edge and expected value, not merely positive values',()=>{
  const result=selectBestPrematchMarket([
    {...base,marketFamily:'match_winner',selection:'away',bet365Odds:2.625,modelProbability:0.39},
    {...base,marketFamily:'totals',selection:'over',line:2.5,bet365Odds:1.9,modelProbability:0.53},
    {...base,marketFamily:'btts',selection:'yes',bet365Odds:1.85,modelProbability:0.54}
  ]);
  assert.equal(result.ok,false);
  assert.ok(result.rejected.some(item=>item.rejectionReasons.includes('MINIMUM_EDGE_REQUIRED')));
});

test('supports governed non-1X2 market families',()=>{
  for(const marketFamily of ['btts','draw_no_bet','double_chance','asian_handicap','team_totals','corners','cards','shots','player_props']){
    const needsLine=['asian_handicap','team_totals','corners','cards','shots','player_props'].includes(marketFamily);
    const needsPush=marketFamily==='draw_no_bet';
    const result=validatePrematchMarketCandidate({...base,marketFamily,selection:'candidate',...(needsLine?{line:1.5}:{}),...(needsPush?{pushProbability:0.25}:{}),bet365Odds:2,modelProbability:0.56});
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
