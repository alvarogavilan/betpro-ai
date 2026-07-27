import assert from 'node:assert/strict';
import test from 'node:test';
import {buildCeoHqModel,handleCeoHq,renderCeoHqHtml} from '../../src/operations/ceo-hq-dashboard.js';

test('CEO HQ elevates real human-review candidates as a CEO decision',()=>{
  const model=buildCeoHqModel({
    pickStatus:{pickLaneOperational:{prematch:{pendingHumanReview:1,nearestBlocker:null},live:{nearestBlocker:'insufficient_bookmakers'},combination:{nearestBlocker:'two_eligible_picks_required'}},privateReviewSummary:{verifiedReceipts:0}},
    xStatus:{postId:null},costs:{proposedMonthlyEur:0},now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.overall,'DECISION_REQUIRED');
  assert.equal(model.summary.pendingReview,1);
  assert.equal(model.decisions[0].id,'PICK_REVIEW');
  assert.equal(model.safety.automaticBetting,false);
  assert.equal(model.safety.automaticPayments,false);
});

test('CEO HQ never claims X publication without a real post id',()=>{
  const model=buildCeoHqModel({xStatus:{ready:true},now:new Date('2026-07-28T10:00:00Z')});
  assert.equal(model.summary.xPostVerified,false);
  assert.match(model.departments.find(item=>item.name==='Marketing y Growth').detail,/Sin postId real/);
});

test('CEO HQ renders separated mobile navigation',()=>{
  const html=renderCeoHqHtml(buildCeoHqModel({now:new Date('2026-07-28T10:00:00Z')}));
  assert.match(html,/Centro de mando/);
  assert.match(html,/viewport-fit=cover/);
  assert.match(html,/>Inicio</);
  assert.match(html,/>Revisiones</);
  assert.match(html,/>Operaciones</);
  assert.match(html,/>Telegram</);
});

test('Telegram counter is clickable and renders exactly two real review pieces',async()=>{
  const pickStatus={
    privateReviewSummary:{candidatesReceived:2,verifiedReceipts:0},
    telegramReviewItems:[
      {id:'tg-1',title:'Betis gana',destination:'Grupo privado',reason:'Comprobar cuota',status:'PENDING'},
      {id:'tg-2',title:'Más de 2,5 goles',destination:'Canal gratis',reason:'Validar texto',status:'PENDING'}
    ]
  };
  const model=buildCeoHqModel({pickStatus,now:new Date('2026-07-28T10:00:00Z')});
  assert.equal(model.summary.telegramCount,2);
  const home=renderCeoHqHtml(model);
  assert.match(home,/href="\/ceo\?view=telegram"/);
  const response=await handleCeoHq(new Request('https://example.com/ceo?view=telegram'),{}, {readPickStatus:async()=>pickStatus});
  const html=await response.text();
  assert.match(html,/Telegram · 2/);
  assert.match(html,/Betis gana/);
  assert.match(html,/Más de 2,5 goles/);
  assert.equal((html.match(/class="review-item"/g)||[]).length,2);
});

test('Telegram count without item details is honest about missing source data',()=>{
  const model=buildCeoHqModel({pickStatus:{privateReviewSummary:{candidatesReceived:2}},now:new Date('2026-07-28T10:00:00Z')});
  const html=renderCeoHqHtml(model,{view:'telegram'});
  assert.equal((html.match(/class="review-item"/g)||[]).length,2);
  assert.match(html,/falta exponer el contenido real/);
});

test('CEO HQ handler aggregates sources without side effects',async()=>{
  const response=await handleCeoHq(new Request('https://example.com/ceo-hq'),{}, {
    readPickStatus:async()=>({pickLaneOperational:{prematch:{nearestBlocker:'insufficient_bookmakers'}}}),
    readXStatus:async()=>({postId:'x-123'}),
    readCosts:async()=>({proposedMonthlyEur:12})
  });
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/12\.00 €/);
  assert.match(html,/x-123/);
});

test('CEO HQ rejects mutating HTTP methods',async()=>{
  const response=await handleCeoHq(new Request('https://example.com/ceo-hq',{method:'POST'}));
  assert.equal(response.status,405);
});
