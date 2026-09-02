import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestLiveBlocker } from '../../src/runtime/live-fast-cycle-v53.js';

test('FAST status reports positive EV rejection instead of an aggregate quote blocker',()=>{
  const scan={
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    events:[{radar:{bet365SignalDiagnostics:{
      finalBlocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',
      totalBet365Quotes:30
    }}}]
  };
  assert.equal(nearestLiveBlocker(scan),'POSITIVE_EXPECTED_VALUE_REQUIRED');
});

test('FAST status preserves exact quote blocker when no later gate was reached',()=>{
  const scan={
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    events:[{radar:{bet365SignalDiagnostics:{finalBlocker:'LIVE_MARKET_QUOTES_REQUIRED'}}}]
  };
  assert.equal(nearestLiveBlocker(scan),'LIVE_MARKET_QUOTES_REQUIRED');
});
