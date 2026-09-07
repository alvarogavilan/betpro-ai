import assert from 'node:assert/strict';
import test from 'node:test';
import {outcomeForTotal,buildRapidSportsBacktest} from '../../src/intelligence/rapid-sports-evidence-backtest.js';

const rec=(id,total,line,selection='Over 5.5',odds=1.8)=>({eventId:id,sport:'esports',format:'EA_FC_QUICK',competition:'Battle football 8 min',startsAt:`2026-08-${String((Number(id.replace(/\D/g,''))%28)+1).padStart(2,'0')}T10:00:00Z`,home:{nickname:'Vitinha'},away:{nickname:'DiamondeX'},score:{home:Math.ceil(total/2),away:Math.floor(total/2),total},settled:true,markets:[{marketName:'Total Goals',selection,line,odds}]});

test('settles only compatible quick-esports total goals',()=>{
  assert.equal(outcomeForTotal(rec('1',7,5.5),rec('1',7,5.5).markets[0]),'WIN');
  assert.equal(outcomeForTotal({...rec('2',7,5.5),format:'CS2'},rec('2',7,5.5).markets[0]),null);
});

test('requires chronological train and holdout samples before evidence ready',()=>{
  const records=[];
  for(let i=1;i<=50;i++)records.push(rec(String(i),i<=42?7:4,5.5));
  const report=buildRapidSportsBacktest(records,{minTrain:30,minHoldout:10,holdoutFraction:0.2,nowMs:Date.parse('2026-09-07T10:30:00Z')});
  const player=report.reports.PLAYER.find(x=>x.key.includes('vitinha'));
  assert.ok(player);
  assert.equal(player.train.samples,40);
  assert.equal(player.holdout.samples,10);
  assert.equal(player.evidenceReady,true);
  assert.equal(report.modelReady,true);
});

test('fails closed on small samples',()=>{
  const report=buildRapidSportsBacktest([rec('1',7,5.5),rec('2',4,5.5)],{minTrain:30,minHoldout:10});
  assert.equal(report.modelReady,false);
  assert.deepEqual(report.blockers,['NO_GROUP_PASSES_TRAIN_HOLDOUT_EVIDENCE_GATE']);
});
