import test from 'node:test';
import assert from 'node:assert/strict';
import {TT_FAMILY_FORMATS,compatibleHistory,evidenceFor} from '../../src/intelligence/rapid-sports-derived-market-evidence.js';

const score={home:3,away:1};
const player=name=>({name,display:name});

function row({competition='Setka Cup A',format='SETKA_CUP',home='Alice',away='Bob',homeScore=3,awayScore=1}={}){
  return{sport:'table_tennis',competition,format,home:player(home),away:player(away),score:{home:homeScore,away:awayScore,total:homeScore+awayScore}};
}

test('TT family fallback is enabled only for explicitly verified table-tennis families',()=>{
  assert.equal(TT_FAMILY_FORMATS.has('SETKA_CUP'),true);
  assert.equal(TT_FAMILY_FORMATS.has('TT_CUP'),true);
  assert.equal(TT_FAMILY_FORMATS.has('LIGA_PRO'),true);
  const tt=compatibleHistory([row()],{sport:'table_tennis',competition:'Setka Cup B',format:'SETKA_CUP',home:player('Alice'),away:player('Carol')});
  assert.equal(tt.allowTtFamilyFallback,true);
  const other=compatibleHistory([row({format:'OTHER_TT'})],{sport:'table_tennis',competition:'Other B',format:'OTHER_TT',home:player('Alice'),away:player('Carol')});
  assert.equal(other.allowTtFamilyFallback,false);
});

test('TT fallback can recover same-family history for the current participants without merging unrelated players',()=>{
  const history=[
    row({competition:'Setka Cup Group A',home:'Alice',away:'Bob'}),
    row({competition:'Setka Cup Group C',home:'Dave',away:'Alice',homeScore:1,awayScore:3}),
    row({competition:'Setka Cup Group D',home:'X',away:'Y'})
  ];
  const event={sport:'table_tennis',competition:'Setka Cup Group B',format:'SETKA_CUP',home:player('Alice'),away:player('Carol')};
  const groups=compatibleHistory(history,event);
  assert.equal(groups.competitionRows.length,0,'literal competition mismatch should remain visible');
  assert.equal(groups.familyRows.length,3);
  assert.equal(groups.familyParticipantRows.length,2,'unrelated X vs Y must not enter participant-bounded fallback');
});

test('esports remains exact-competition only and never receives TT family fallback',()=>{
  const history=[{sport:'esports',competition:'League A',format:'CS2',seriesFormat:'BO3',home:player('NAVI'),away:player('G2'),score}];
  const event={sport:'esports',competition:'League B',format:'CS2',seriesFormat:'BO3',seriesFormatExplicit:true,home:player('NAVI'),away:player('Vitality')};
  const groups=compatibleHistory(history,event);
  assert.equal(groups.competitionRows.length,0);
  assert.equal(groups.familyRows.length,0);
  assert.equal(groups.familyParticipantRows.length,0);
  assert.equal(groups.allowTtFamilyFallback,false);
});

test('TT handicap evidence stays participant-bounded and never uses family-wide totals scope',()=>{
  const history=Array.from({length:8},(_,i)=>row({competition:`Setka Cup Group ${i%2?'A':'C'}`,home:i%2?'Alice':'Opponent',away:i%2?'Opponent':'Alice',homeScore:i%2?3:1,awayScore:i%2?1:3}));
  const event={sport:'table_tennis',competition:'Setka Cup Group B',format:'SETKA_CUP',home:player('Alice'),away:player('Carol')};
  const market={marketName:'Spread',selection:'HOME',line:-1.5};
  const evidence=evidenceFor(history,event,market,{minTrain:3,minHoldout:1});
  assert.deepEqual(evidence.map(x=>x.scope),['COMPETITION_DERIVATIVE','COMPETITION_PARTICIPANTS_DERIVATIVE','COMPETITION_H2H_DERIVATIVE','TT_FAMILY_PARTICIPANTS_DERIVATIVE']);
  assert.equal(evidence[0].samples,0);
  assert.ok(evidence[3].samples>0);
});

test('TT total sets may use all settled matches in the same verified family while preserving train and holdout gates',()=>{
  const history=[
    ...Array.from({length:6},(_,i)=>row({competition:`Setka Cup Group ${i}`,home:'Alice',away:`Opponent ${i}`,homeScore:3,awayScore:1})),
    ...Array.from({length:6},(_,i)=>row({competition:`Setka Cup Other ${i}`,home:`X ${i}`,away:`Y ${i}`,homeScore:3,awayScore:2}))
  ];
  const event={sport:'table_tennis',competition:'Setka Cup New Group',format:'SETKA_CUP',home:player('New A'),away:player('New B')};
  const market={marketName:'Totals',selection:'Over 3.5',line:3.5};
  const evidence=evidenceFor(history,event,market,{minTrain:6,minHoldout:3});
  assert.deepEqual(evidence.map(x=>x.scope),['COMPETITION_DERIVATIVE','COMPETITION_PARTICIPANTS_DERIVATIVE','COMPETITION_H2H_DERIVATIVE','TT_FAMILY_PARTICIPANTS_DERIVATIVE','TT_FAMILY_TOTAL_DERIVATIVE']);
  const familyTotal=evidence.at(-1);
  assert.equal(familyTotal.samples,12);
  assert.equal(familyTotal.train.samples,9);
  assert.equal(familyTotal.holdout.samples,3);
  assert.equal(familyTotal.evidenceReady,true);
});
