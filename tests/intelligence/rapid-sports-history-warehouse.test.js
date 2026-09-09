import assert from 'node:assert/strict';
import test from 'node:test';
import {participant,scoreFrom,classifyEsportsFormat,tableTennisFormat,aggregate,normalizeRecord,mirrorSportForInternal,SPORTS,MIRROR_SPORTS} from '../../src/intelligence/rapid-sports-history-warehouse.js';

test('parses nickname labels and explicit scores',()=>{
  assert.equal(participant('Germany (Vitinha)').nickname,'Vitinha');
  assert.deepEqual(scoreFrom({homeScore:4,awayScore:2}),{home:4,away:2,total:6});
  assert.deepEqual(scoreFrom({score:'3-1'}),{home:3,away:1,total:4});
});

test('keeps esports quick football isolated from other games',()=>{
  assert.equal(classifyEsportsFormat({competition:'Battle football 8 min'}),'EA_FC_QUICK');
  assert.equal(classifyEsportsFormat({competition:'Counter-Strike 2'}),'CS2');
});

test('recognizes common rapid table-tennis competitions',()=>{
  assert.equal(tableTennisFormat({competition:'Setka Cup'}),'SETKA_CUP');
  assert.equal(tableTennisFormat({competition:'TT Cup'}),'TT_CUP');
  assert.equal(tableTennisFormat({competition:'Liga Pro'}),'LIGA_PRO');
});

test('maps the internal table-tennis model identity to the actual mirror storage key',()=>{
  assert.equal(SPORTS.TABLE_TENNIS,'table_tennis');
  assert.equal(MIRROR_SPORTS.TABLE_TENNIS,'table-tennis');
  assert.equal(mirrorSportForInternal(SPORTS.TABLE_TENNIS),'table-tennis');
  assert.equal(mirrorSportForInternal(SPORTS.ESPORTS),'esports');
});

test('aggregates settled player and h2h evidence without declaring model ready',()=>{
  const a=normalizeRecord('esports',{eventId:'e1',competition:'Battle football 8 min',homeTeam:'Germany (Vitinha)',awayTeam:'Belgium (DiamondeX)',homeScore:4,awayScore:2,markets:[]});
  const b=normalizeRecord('table_tennis',{eventId:'t1',competition:'Setka Cup',homeTeam:'Ivan Petrov',awayTeam:'Marek Novak',homeScore:3,awayScore:1,markets:[]});
  const s=aggregate([a,b]);
  assert.equal(s.players.length,4);
  assert.equal(s.h2h.length,2);
  assert.equal(s.h2h[0].settled,1);
});
