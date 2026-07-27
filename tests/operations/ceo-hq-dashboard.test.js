import assert from 'node:assert/strict';
import test from 'node:test';
import {buildCeoHqModel,handleCeoHq,renderCeoHqHtml} from '../../src/operations/ceo-hq-dashboard.js';

test('CEO HQ elevates real human-review candidates into the CEO attention queue',()=>{
  const model=buildCeoHqModel({
    pickStatus:{pickLaneOperational:{prematch:{pendingHumanReview:1,nearestBlocker:null},live:{nearestBlocker:'insufficient_bookmakers'},combination:{nearestBlocker:'two_eligible_picks_required'}},privateReviewSummary:{verifiedReceipts:0}},
    xStatus:{postId:null},costs:{proposedMonthlyEur:0},now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.overall,'DECISION_REQUIRED');
  assert.equal(model.summary.pendingReview,1);
  assert.match(model.attention[0].title,/1 candidato/);
  assert.equal(model.safety.automaticBetting,false);
  assert.equal(model.safety.automaticPayments,false);
});

test('CEO HQ never claims X publication without a real post id',()=>{
  const model=buildCeoHqModel({xStatus:{ready:true},now:new Date('2026-07-28T10:00:00Z')});
  assert.equal(model.summary.xPostVerified,false);
  assert.match(model.marketing.detail,/No existe un postId real/);
  const marketing=model.directors.find(item=>item.id==='marketing');
  assert.match(marketing.headline,/No puedo recomendar publicar/);
  assert.match(marketing.evidence,/Sin postId verificable/);
});

test('CEO HQ renders the CEO office and executive directors briefing',()=>{
  const html=renderCeoHqHtml(buildCeoHqModel({now:new Date('2026-07-28T10:00:00Z')}));
  assert.match(html,/Buenos días, Álvaro/);
  assert.match(html,/viewport-fit=cover/);
  assert.match(html,/Lo que debes hacer hoy/i);
  assert.match(html,/Consejo de dirección/i);
  assert.match(html,/Los directores toman la palabra/);
  assert.match(html,/Director de Marketing/);
  assert.match(html,/Director de Compras/);
  assert.match(html,/Director Financiero/);
  assert.match(html,/Director Deportivo/);
  assert.match(html,/Base de operaciones/);
  assert.doesNotMatch(html,/href="\/ceo\?view=/);
});

test('CEO HQ directors provide concrete, evidence-bound recommendations',()=>{
  const model=buildCeoHqModel({
    pickStatus:{pickLaneOperational:{prematch:{nearestBlocker:'insufficient_bookmakers'}}},
    costs:{proposedMonthlyEur:0},
    now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.directors.length,7);
  const purchases=model.directors.find(item=>item.id==='purchases');
  const operations=model.directors.find(item=>item.id==='operations');
  const cto=model.directors.find(item=>item.id==='cto');
  assert.equal(purchases.headline,'No recomiendo comprar nada hoy');
  assert.match(purchases.opinion,/Mantener el gasto en 0 €/);
  assert.match(operations.opinion,/insufficient_bookmakers/);
  assert.match(cto.opinion,/No recomiendo un refactor amplio/);
});

test('CEO HQ exposes the existing governed tools from one screen',()=>{
  const model=buildCeoHqModel({now:new Date('2026-07-28T10:00:00Z')});
  const hrefs=model.tools.map(tool=>tool.href);
  assert.ok(hrefs.includes('/api/operations/pick-status'));
  assert.ok(hrefs.includes('/live/picks-scan-now'));
  assert.ok(hrefs.includes('/live/production-audit'));
  assert.ok(hrefs.includes('/api/operations/first-pick-audit-summary'));
  assert.ok(hrefs.includes('/live/readiness-console'));
  assert.ok(hrefs.includes('/live/radar-console'));
  assert.ok(hrefs.includes('/live/bet365-verify-console'));
  assert.ok(hrefs.includes('/live/bible-console'));
  const html=renderCeoHqHtml(model);
  assert.equal((html.match(/class="tool"/g)||[]).length,model.tools.length);
  assert.match(html,/Auditoría de producción/);
  assert.match(html,/Biblia interactiva/);
});

test('Telegram renders exactly two real review pieces inside the same screen',async()=>{
  const pickStatus={
    privateReviewSummary:{candidatesReceived:2,verifiedReceipts:0},
    telegramReviewItems:[
      {id:'tg-1',title:'Betis gana',destination:'Grupo privado',reason:'Comprobar cuota',status:'PENDING'},
      {id:'tg-2',title:'Más de 2,5 goles',destination:'Canal gratis',reason:'Validar texto',status:'PENDING'}
    ]
  };
  const response=await handleCeoHq(new Request('https://example.com/ceo'),{}, {readPickStatus:async()=>pickStatus});
  const html=await response.text();
  assert.match(html,/Telegram · 2/);
  assert.match(html,/Betis gana/);
  assert.match(html,/Más de 2,5 goles/);
  assert.equal((html.match(/class="review-item"/g)||[]).length,2);
  assert.match(html,/Ver piezas detectadas/);
});

test('Telegram count without item details is honest about missing source data',()=>{
  const model=buildCeoHqModel({pickStatus:{privateReviewSummary:{candidatesReceived:2}},now:new Date('2026-07-28T10:00:00Z')});
  const html=renderCeoHqHtml(model);
  assert.equal((html.match(/class="review-item"/g)||[]).length,2);
  assert.match(html,/Solo existe el contador agregado/);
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
  assert.match(html,/Prioridad inmediata/);
  assert.match(html,/Compra propuesta: 12\.00 € al mes/);
});

test('CEO HQ fails closed when the core pick-status source is unavailable',()=>{
  const model=buildCeoHqModel({
    pickStatus:{error:'pick_status_http_503',sourceStatus:503,source:'pick_status'},
    now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.overall,'CRITICAL');
  assert.equal(model.engineering.status,'CRITICAL');
  assert.match(model.engineering.detail,/pick_status_http_503/);
  const cto=model.directors.find(item=>item.id==='cto');
  assert.equal(cto.status,'CRITICAL');
  assert.match(cto.opinion,/pick_status_http_503/);
  const html=renderCeoHqHtml(model);
  assert.match(html,/Crítico/);
  assert.match(html,/pick_status_http_503/);
});

test('CEO HQ distinguishes an unavailable X source from a missing post id',()=>{
  const model=buildCeoHqModel({
    xStatus:{sourceError:'x_status_http_503',sourceStatus:503,source:'x_status'},
    now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.overall,'CRITICAL');
  assert.equal(model.marketing.status,'CRITICAL');
  assert.match(model.marketing.detail,/x_status_http_503/);
  assert.equal(model.summary.xPostVerified,false);
  const marketing=model.directors.find(item=>item.id==='marketing');
  assert.equal(marketing.status,'CRITICAL');
  assert.match(marketing.headline,/No puedo comprobar/);
  assert.ok(model.attention.some(item=>/Estado de X no disponible/.test(item.title)));
});

test('CEO HQ labels an explicitly unconfigured X integration without claiming an outage',()=>{
  const model=buildCeoHqModel({
    xStatus:{configured:false,status:'NOT_CONFIGURED'},
    now:new Date('2026-07-28T10:00:00Z')
  });
  assert.equal(model.marketing.status,'WATCH');
  assert.match(model.marketing.detail,/configuración operativa/);
  const marketing=model.directors.find(item=>item.id==='marketing');
  assert.match(marketing.headline,/X no está configurado/);
  assert.doesNotMatch(marketing.opinion,/no está disponible/i);
});

test('CEO HQ rejects mutating HTTP methods',async()=>{
  const response=await handleCeoHq(new Request('https://example.com/ceo-hq',{method:'POST'}));
  assert.equal(response.status,405);
});
