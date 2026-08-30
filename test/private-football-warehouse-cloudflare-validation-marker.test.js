import test from 'node:test';
import assert from 'node:assert/strict';
import { RESEARCH_WORKFLOW } from '../src/intelligence/private-football-source-registry.js';

test('research sources can only reach production through validation workflow',()=>{
  assert.deepEqual(RESEARCH_WORKFLOW,['SOURCE','HYPOTHESIS','FORMALIZE','BACKTEST','HOLDOUT','PROSPECTIVE','ACCEPT_OR_REJECT']);
});