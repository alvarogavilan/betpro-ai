import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleHistory,evidenceFor} from '../../src/intelligence/rapid-sports-derived-market-evidence.js';

const p=name=>({name,display:name});
function row({competition='League A',format='CS2',seriesFormat='BO3',home='NAVI',away='G2',homeScore=2,awayScore=0}={}){
  return{sport:'esports',competition,format,seriesFormat,home:p(home),away:p(away),score:{home:homeScore,away:awayScore,total:homeScore+awayScore}};
}

test('verified esports fallback can cross competition names only for same game, compatible series and current participant',()=>{
  const history=[
    row({competition:'League A',home:'NAVI',away:'G2'}),
    row({competition:'League C',home:'Vitality',away:'NAVI',homeScore:0,awayScore:2}),
    row({competition:'League D',home:'Spirit',away:'FaZe'}),
    row({competition:'League E',format:'LOL',home:'NAVI',away:'G2'}),
    row({competition:'League F',seriesFormat:'BO5',home:'NAVI',away:'G2',homeScore:3,awayScore:1})
  ];
  const event={sport:'esports',competition:'League B',format:'CS2',seriesFormat:'BO3',seriesFormatExplicit:true,home:p('NAVI'),away:p('MOUZ')};
  const groups=compatibleHistory(history,event);
  assert.equal(groups.competitionRows.length,0);
  assert.equal(groups.allowEsportsParticipantFallback,true);
  assert.equal(groups.esportsFormatRows.length,3,'same-game BO3 rows only; LOL and BO5 excluded');
  assert.equal(groups.esportsParticipantRows.length,2,'unrelated Spirit vs FaZe excluded');
});

test('unknown/unverified esports formats remain exact-competition only',()=>{
  const history=[row({format:'EA_FC_QUICK',competition:'Cup A',home:'A',away:'B'})];
  const event={sport:'esports',competition:'Cup B',format:'EA_FC_QUICK',seriesFormat:'UNKNOWN',seriesFormatExplicit:false,home:p('A'),away:p('C')};
  const groups=compatibleHistory(history,event);
  assert.equal(groups.allowEsportsParticipantFallback,false);
  assert.equal(groups.esportsParticipantRows.length,0);
});

test('esports map handicap remains participant-bounded while preserving exact scopes',()=>{
  const history=Array.from({length:8},(_,i)=>row({competition:`League ${i%2?'A':'C'}`,home:i%2?'NAVI':'Opponent',away:i%2?'Opponent':'NAVI',homeScore:i%2?2:0,awayScore:i%2?0:2}));
  const event={sport:'esports',competition:'League B',format:'CS2',seriesFormat:'BO3',seriesFormatExplicit:true,home:p('NAVI'),away:p('MOUZ')};
  const market={marketName:'Spread',selection:'HOME',line:-1.5};
  const evidence=evidenceFor(history,event,market,{minTrain:3,minHoldout:1});
  assert.deepEqual(evidence.map(x=>x.scope),['COMPETITION_DERIVATIVE','COMPETITION_PARTICIPANTS_DERIVATIVE','COMPETITION_H2H_DERIVATIVE','ESPORTS_FORMAT_PARTICIPANTS_DERIVATIVE']);
  assert.equal(evidence[0].samples,0);
  assert.ok(evidence[3].samples>0);
});

test('esports total maps may use all compatible settled series of the same verified game and BO format',()=>{
  const history=[
    ...Array.from({length:6},(_,i)=>row({competition:`CS2 League ${i}`,home:'NAVI',away:`Opponent ${i}`,homeScore:2,awayScore:1})),
    ...Array.from({length:6},(_,i)=>row({competition:`CS2 Other ${i}`,home:`X ${i}`,away:`Y ${i}`,homeScore:2,awayScore:1})),
    row({competition:'Wrong BO5',seriesFormat:'BO5',home:'X',away:'Y',homeScore:3,awayScore:1}),
    row({competition:'Wrong Game',format:'LOL',home:'X',away:'Y',homeScore:2,awayScore:1})
  ];
  const event={sport:'esports',competition:'Fresh CS2 League',format:'CS2',seriesFormat:'BO3',seriesFormatExplicit:true,home:p('Fresh A'),away:p('Fresh B')};
  const market={marketName:'Totals',selection:'Over 2.5',line:2.5};
  const evidence=evidenceFor(history,event,market,{minTrain:6,minHoldout:3});
  assert.deepEqual(evidence.map(x=>x.scope),['COMPETITION_DERIVATIVE','COMPETITION_PARTICIPANTS_DERIVATIVE','COMPETITION_H2H_DERIVATIVE','ESPORTS_FORMAT_PARTICIPANTS_DERIVATIVE','ESPORTS_FORMAT_TOTAL_DERIVATIVE']);
  const formatTotal=evidence.at(-1);
  assert.equal(formatTotal.samples,12,'BO5 and other games must not enter CS2 BO3 total-map evidence');
  assert.equal(formatTotal.train.samples,9);
  assert.equal(formatTotal.holdout.samples,3);
  assert.equal(formatTotal.evidenceReady,true);
});
