import assert from 'node:assert/strict';
import test from 'node:test';
import { staleVisibleState } from '../../src/operations/manual-prematch-market-audit.js';

test('stale manual prematch state does not expose obsolete provider failures',()=>{
  const stale={
    version:'betpro-manual-prematch-market-audit-v43',
    status:'pending',
    initialized:true,
    dateMadrid:'2026-07-25',
    catalog:[{id:'old-event'}],
    cursor:1,
    failures:{odds_api_io_http_403:250},
    provider:{preflightBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED',peerDiscovery:{nearestError:'provider_http_401'}},
    peerDiscovery:{fullMarketPrefetch:{attempted:true,error:'odds_api_io_http_403'}},
    result:{ready:false,nearestBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'}
  };
  const visible=staleVisibleState(stale,Date.parse('2026-07-26T18:30:00.000Z'));
  assert.equal(visible.status,'pending');
  assert.equal(visible.initialized,false);
  assert.deepEqual(visible.failures,{});
  assert.equal(visible.provider.preflightBlocker,'DAILY_ROLLOVER_REQUIRED');
  assert.deepEqual(visible.peerDiscovery,{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'});
  assert.equal(visible.result.nearestBlocker,'DAILY_ROLLOVER_REQUIRED');
  assert.equal(visible.dailyRolloverRequired,true);
  assert.deepEqual(visible.catalog,[]);
});
