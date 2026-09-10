import test from 'node:test';
import assert from 'node:assert/strict';
import {minAcceptableOddFromProbability,compactRangeCandidate} from '../../src/runtime/live-prematch-entrypoint-v61.js';

test('price floor satisfies both 2% EV and 1.5% edge',()=>{
  const p=0.57;
  const floor=minAcceptableOddFromProbability(p);
  assert.ok(floor>=1.4);
  assert.ok(p*floor-1>=0.02-1e-12);
  assert.ok(p-(1/floor)>=0.015-1e-12);
});

test('derived market can remain reviewable without claiming an exact Bet365 quote',()=>{
  const row=compactRangeCandidate({eventId:'jdg-aq',sport:'esports',competition:'China Evolution Series',marketName:'Map Handicap',selection:'JD Gaming +1.5',line:1.5,fairProbabilityConservative:0.57,odds:1.80,evidence:{evidenceReady:true}});
  assert.equal(row.status,'PRICE_RANGE_REVIEW_ELIGIBLE');
  assert.equal(row.exactBet365Verified,false);
  assert.equal(row.exactBet365RequiredForOfficialPick,false);
  assert.equal(row.humanPriceCheckRequired,true);
  assert.ok(row.minAcceptableOdd<=1.80);
});

test('match winner remains analysis-only even with strong model and price',()=>{
  const row=compactRangeCandidate({eventId:'x',sport:'esports',marketName:'Match Winner',selection:'Team A',fairProbabilityConservative:0.70,odds:1.60,evidence:{evidenceReady:true}});
  assert.equal(row.status,'ANALYSIS_ONLY_MATCH_WINNER');
});
