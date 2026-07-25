import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOfficialScoreOutcome } from '../../src/operations/automatic-shadow-settlement.js';

function record(overrides={}){
  return {market:'match winner',selection:'home',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'match winner',selection:'home'},...overrides};
}

test('settles a match winner from official score',()=>{
  const result=resolveOfficialScoreOutcome(record(),2,0);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
  assert.match(result.explanation,/2-0/);
});

test('settles BTTS without inventing context',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'BTTS',selection:'Yes',publication:{homeTeam:'A',awayTeam:'B',market:'BTTS',selection:'Yes'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
});

test('returns VOID for DNB draw',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'Draw No Bet',selection:'Sevilla',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'Draw No Bet',selection:'Sevilla'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'VOID');
});

test('blocks unsupported markets instead of guessing',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'player shots',selection:'Player over 2.5',publication:{homeTeam:'A',awayTeam:'B',market:'player shots',selection:'Player over 2.5'}}),2,1);
  assert.equal(result.ok,false);
  assert.equal(result.blocker,'UNSUPPORTED_AUTOMATIC_SETTLEMENT_MARKET');
});