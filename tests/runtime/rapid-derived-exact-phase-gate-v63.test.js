import test from 'node:test';
import assert from 'node:assert/strict';
import {exactBlockerCounts,verifyByPhase} from '../../src/runtime/live-prematch-entrypoint-v63.js';

test('derived exact blocker counts preserve final-gate cause',()=>{
  const counts=exactBlockerCounts([
    {exactBet365:{blockers:['BET365_EXACT_QUOTE_STALE']}},
    {exactBet365:{blockers:['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND']}},
    {exactBet365:{blockers:['BET365_EXACT_QUOTE_STALE']}}
  ]);
  assert.equal(counts.BET365_EXACT_QUOTE_STALE,2);
  assert.equal(counts.BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND,1);
});

test('phase verifier handles empty candidate set without handoff candidates',async()=>{
  const result=await verifyByPhase({},[],Date.now());
  assert.deepEqual(result.passed,[]);
  assert.deepEqual(result.failed,[]);
  assert.equal(result.counts.input,0);
  assert.equal(result.counts.liveInput,0);
  assert.equal(result.counts.prematchInput,0);
});
