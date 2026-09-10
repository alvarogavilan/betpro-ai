import test from 'node:test';
import assert from 'node:assert/strict';
import {outcomeFor,evidenceFor} from '../../src/intelligence/rapid-sports-derived-market-evidence.js';

const p=name=>({name,display:name});
const event={competition:'Valorant Test',format:'BO3',home:p('JD Gaming'),away:p('Any Questions Gaming')};
const market={marketName:'Map Handicap',selection:'JD Gaming +1.5',line:1.5};

test('map handicap follows the selected participant even when historical home/away side flips',()=>{
  const asHome={competition:'Valorant Test',format:'BO3',home:p('JD Gaming'),away:p('Other'),score:{home:1,away:2}};
  const asAway={competition:'Valorant Test',format:'BO3',home:p('Other'),away:p('JD Gaming'),score:{home:2,away:1}};
  const sweptAway={competition:'Valorant Test',format:'BO3',home:p('Other'),away:p('JD Gaming'),score:{home:2,away:0}};
  assert.equal(outcomeFor(asHome,event,market),true);
  assert.equal(outcomeFor(asAway,event,market),true);
  assert.equal(outcomeFor(sweptAway,event,market),false);
});

test('named handicap evidence ignores unrelated competition rows instead of treating current HOME as every historical HOME',()=>{
  const history=[
    {competition:'Valorant Test',format:'BO3',home:p('Unrelated A'),away:p('Unrelated B'),score:{home:2,away:0}},
    {competition:'Valorant Test',format:'BO3',home:p('JD Gaming'),away:p('Other'),score:{home:1,away:2}},
    {competition:'Valorant Test',format:'BO3',home:p('Other'),away:p('JD Gaming'),score:{home:2,away:0}},
  ];
  const groups=evidenceFor(history,event,market,{minTrain:1,minHoldout:1,holdoutFraction:0.5});
  const competition=groups.find(g=>g.scope==='COMPETITION_DERIVATIVE');
  assert.equal(competition.samples,2);
  assert.equal(competition.hitRate,0.5);
});
