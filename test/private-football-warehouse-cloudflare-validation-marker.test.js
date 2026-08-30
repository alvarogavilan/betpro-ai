import test from 'node:test';
import assert from 'node:assert/strict';
import { RESEARCH_WORKFLOW, SOURCES } from '../src/intelligence/private-football-source-registry.js';

test('research sources can only reach production through validation workflow',()=>{
  assert.deepEqual(RESEARCH_WORKFLOW,['SOURCE','HYPOTHESIS','FORMALIZE','BACKTEST','HOLDOUT','PROSPECTIVE','ACCEPT_OR_REJECT']);
});

test('restricted score platforms stay blocked from automated database extraction',()=>{
  for(const id of ['sofascore','flashscore']){
    const source=SOURCES.find(item=>item.id===id);
    assert.equal(source?.priority,'BLOCKED');
    assert.match(source?.automation||'',/FORBIDDEN_AUTOMATED_EXTRACTION/);
  }
});