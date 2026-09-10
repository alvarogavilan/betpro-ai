import test from 'node:test';
import assert from 'node:assert/strict';
import {fingerprint,message} from '../../src/operations/rapid-sports-telegram-diagnostic.js';

test('diagnostic message exposes rapid-sports funnel counts and blockers without secrets',()=>{
  const report={counts:{prematchEsports:4,prematchTableTennis:7,liveEsports:2,liveTableTennis:8,settledEsports:120,settledTableTennis:600,derivedMarketsSeen:31,statisticallyReady:3,liveStatisticallyReady:1,strong:2,high:1},reviewHandoff:{candidatesReceived:3,attempts:1,successful:0,blockers:['LIVE_QUOTE_STALE']},candidates:[]};
  const body=message(report);
  assert.match(body,/ESPORTS/);
  assert.match(body,/TENIS MESA/);
  assert.match(body,/Statistically ready/);
  assert.match(body,/LIVE_QUOTE_STALE/);
  assert.doesNotMatch(body,/token|apiKey|secret/i);
});

test('fingerprint changes when the funnel changes',()=>{
  const a={counts:{statisticallyReady:0},reviewHandoff:{blockers:[]}};
  const b={counts:{statisticallyReady:1},reviewHandoff:{blockers:[]}};
  assert.notEqual(fingerprint(a),fingerprint(b));
});
