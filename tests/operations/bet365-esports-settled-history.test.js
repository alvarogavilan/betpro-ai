import assert from 'node:assert/strict';
import test from 'node:test';
import {explicitScorePair,inferGameFamily,normalizeSettledEvent} from '../../src/operations/bet365-esports-settled-history.js';

test('extracts only explicit settled score pairs',()=>{
  assert.deepEqual(explicitScorePair({homeScore:4,awayScore:2}),{home:4,away:2,total:6,source:'homeScore_awayScore'});
  assert.deepEqual(explicitScorePair({periods:{ft:{home:3,away:1}}}),{home:3,away:1,total:4,source:'periods.ft.home_away'});
  assert.equal(explicitScorePair({score:'4-2'}),null);
});

test('classifies quick EA FC style competitions without mixing other esports',()=>{
  assert.equal(inferGameFamily({league:{name:'eSoccer Battle - 8 mins play'}}),'EA_FC_QUICK');
  assert.equal(inferGameFamily({league:{name:'Counter-Strike 2 Pro League'}}),'CS2');
  assert.equal(inferGameFamily({league:{name:'Unknown Cup'}}),'UNCLASSIFIED');
});

test('normalizes settled nickname result and fails closed if score absent',()=>{
  const a=normalizeSettledEvent({id:'1',status:'settled',home:'Germany (Vitinha)',away:'Belgium (DiamondeX)',homeScore:4,awayScore:3,league:{name:'eSoccer Battle - 8 mins play'}} ,'2026-09-07T10:00:00Z');
  assert.equal(a.home.nickname,'Vitinha');
  assert.equal(a.away.nickname,'DiamondeX');
  assert.equal(a.score.total,7);
  assert.equal(a.settledScoreUsable,true);
  const b=normalizeSettledEvent({id:'2',status:'settled',home:'A (One)',away:'B (Two)'},'2026-09-07T10:00:00Z');
  assert.equal(b.score,null);
  assert.equal(b.settledScoreUsable,false);
});
