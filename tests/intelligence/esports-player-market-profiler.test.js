import assert from 'node:assert/strict';
import test from 'node:test';
import {parseParticipant,marketRows,summarizeParticipant} from '../../src/intelligence/esports-player-market-profiler.js';

test('parses eSports nickname from Bet365-style participant label',()=>{
  assert.deepEqual(parseParticipant('Germany (Vitinha)'),{display:'Germany (Vitinha)',team:'Germany',nickname:'Vitinha'});
  assert.deepEqual(parseParticipant('RB Leipzig (Flewless_p...)').nickname,'Flewless_p...');
  assert.equal(parseParticipant('NoNick Team').nickname,null);
});

test('extracts only total-goals over/under rows from raw Bet365 markets',()=>{
  const rows=marketRows({eventId:'e1',capturedAt:'2026-09-07T10:00:00Z',markets:[
    {name:'Total Goals',odds:[{selection:'Over 5.5',line:5.5,odd:1.74},{selection:'Under 5.5',line:5.5,odd:1.95}]},
    {name:'Match Winner',odds:[{selection:'Germany',odd:1.7}]}
  ]});
  assert.equal(rows.length,2);
  assert.equal(rows[0].side,'OVER');
  assert.equal(rows[0].line,5.5);
  assert.equal(rows[0].odds,1.74);
});

test('profile remains fail-closed without settled outcome samples',()=>{
  const events=[{home:{nickname:'Vitinha'},away:{nickname:'DiamondeX'},totalQuotes:[{side:'OVER',line:5.5,odds:1.74},{side:'UNDER',line:5.5,odds:1.95}]}];
  const p=summarizeParticipant('Vitinha',events);
  assert.equal(p.eventSamples,1);
  assert.equal(p.modelReady,false);
  assert.deepEqual(p.blockers,['NO_SETTLED_ESPORTS_OUTCOME_HISTORY']);
});
