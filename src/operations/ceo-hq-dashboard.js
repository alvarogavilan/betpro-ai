const HTML_HEADERS={
  'content-type':'text/html; charset=utf-8',
  'cache-control':'no-store',
  'x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer'
};

function clean(value){return String(value??'').trim();}
function number(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;}
function escapeHtml(value){return clean(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));}
function lane(status={},name){
  const blocker=clean(status?.nearestBlocker)||'Sin evidencia suficiente';
  const ready=number(status?.picksReadyForReview||status?.pendingHumanReview||0);
  return {name,status:ready>0?'DECISION_REQUIRED':blocker?'WATCH':'GREEN',blocker,ready};
}

export function buildCeoHqModel({pickStatus={},xStatus={},costs={},now=new Date()}={}){
  const lanes=pickStatus?.lanes||pickStatus?.pickLaneOperational||{};
  const prematch=lane(lanes?.prematch||{},'PREMATCH');
  const live=lane(lanes?.live||{},'LIVE');
  const combination=lane(lanes?.combination||{},'COMBINACIONES');
  const verifiedReceipts=number(pickStatus?.privateReviewSummary?.verifiedReceipts||pickStatus?.verifiedReceipts);
  const pendingReview=prematch.ready+live.ready+combination.ready;
  const xPostId=clean(xStatus?.postId||xStatus?.latestPostId);
  const proposedCost=number(costs?.proposedMonthlyEur);
  const decisions=[];
  if(pendingReview>0)decisions.push({id:'PICK_REVIEW',title:`${pendingReview} candidato(s) requieren revisión humana`,risk:'HIGH',actions:['APPROVE','REJECT','OPEN_DETAIL']});
  if(proposedCost>0)decisions.push({id:'COST_PROPOSAL',title:`Gasto propuesto: ${proposedCost.toFixed(2)} € al mes`,risk:'MEDIUM',actions:['APPROVE','REJECT','POSTPONE','OPEN_DETAIL']});
  const departments=[
    {name:'Picks y Operaciones',status:pendingReview>0?'DECISION_REQUIRED':'WATCH',detail:pendingReview>0?'Revisión humana pendiente':'Sin candidato real verificado'},
    {name:'CTO e Ingeniería',status:clean(pickStatus?.error)?'CRITICAL':'GREEN',detail:clean(pickStatus?.error)||'Sin incidencia productiva declarada por este endpoint'},
    {name:'Marketing y Growth',status:xPostId?'GREEN':'WATCH',detail:xPostId?`Último post verificable: ${xPostId}`:'Sin postId real verificado'},
    {name:'Infraestructura y Costes',status:proposedCost>0?'DECISION_REQUIRED':'GREEN',detail:proposedCost>0?`${proposedCost.toFixed(2)} € al mes pendientes de decisión`:'Gasto nuevo recomendado: 0 €'},
    {name:'Seguridad y Gobierno',status:'GREEN',detail:'Dry-run, revisión humana y prohibición de apuestas/pagos automáticos'}
  ];
  const overall=departments.some(item=>item.status==='CRITICAL')?'CRITICAL':decisions.length?'DECISION_REQUIRED':departments.some(item=>item.status==='WATCH')?'WATCH':'GREEN';
  return {
    generatedAt:now.toISOString(),timezone:'Europe/Madrid',overall,
    summary:{pendingReview,verifiedReceipts,xPostVerified:Boolean(xPostId),proposedMonthlyEur:proposedCost},
    lanes:[prematch,live,combination],departments,decisions,
    safety:{humanReviewRequired:true,automaticBetting:false,automaticPayments:false,publicPickPublicationWithoutApproval:false},
    sources:['/api/operations/pick-status','/api/marketing/x/status']
  };
}

function statusClass(value){return `status ${clean(value).toLowerCase()}`;}
function renderCards(items){return items.map(item=>`<article class="card"><div class="row"><h3>${escapeHtml(item.name||item.title)}</h3><span class="${statusClass(item.status||item.risk)}">${escapeHtml(item.status||item.risk)}</span></div><p>${escapeHtml(item.detail||item.blocker||'')}</p>${item.ready?`<strong>${item.ready} pendiente(s)</strong>`:''}</article>`).join('');}
function renderDecisions(items){
  if(!items.length)return '<div class="empty">No hay decisiones pendientes del CEO.</div>';
  return items.map(item=>`<article class="decision"><h3>${escapeHtml(item.title)}</h3><div class="buttons">${item.actions.map(action=>`<button type="button" disabled title="Se habilitará tras añadir autenticación y auditoría">${escapeHtml(action.replaceAll('_',' '))}</button>`).join('')}</div><small>Modo seguro: lectura y propuesta. Las acciones aún no ejecutan cambios.</small></article>`).join('');
}

export function renderCeoHqHtml(model){
  const data=JSON.stringify(model).replace(/</g,'\\u003c');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>BetPro AI — CEO HQ</title><style>
  :root{color-scheme:dark;--bg:#071019;--panel:#0d1924;--line:#213143;--text:#f4f7fb;--muted:#9caabc;--accent:#65d1ff;--green:#53e59a;--watch:#ffd166;--critical:#ff6b6b;--decision:#a78bfa}*{box-sizing:border-box}body{margin:0;background:linear-gradient(180deg,#061018,#0a111b);color:var(--text);font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:1180px;margin:auto;padding:22px 16px 80px}.hero{border:1px solid var(--line);background:radial-gradient(circle at top right,#153450 0,transparent 40%),var(--panel);border-radius:24px;padding:24px}.eyebrow{color:var(--accent);font-weight:800;letter-spacing:.12em;font-size:.72rem}.hero h1{font-size:clamp(2rem,8vw,4.5rem);margin:.35rem 0}.muted{color:var(--muted)}.metrics,.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px}.metric,.card,.decision,.empty{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:16px}.metric strong{display:block;font-size:1.8rem}.section{margin-top:28px}.section h2{margin-bottom:12px}.row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.card h3,.decision h3{margin:0 0 8px}.status{font-size:.67rem;font-weight:900;padding:6px 9px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}.green{color:var(--green)}.watch,.medium{color:var(--watch)}.critical,.high{color:var(--critical)}.decision_required{color:var(--decision)}.buttons{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}button{border:1px solid var(--line);background:#122232;color:var(--muted);padding:11px 13px;border-radius:12px;font-weight:800}footer{margin-top:36px;color:var(--muted);font-size:.85rem}@media(max-width:520px){main{padding:12px 12px 60px}.hero{padding:20px}.row{align-items:center}}
  </style></head><body><main><section class="hero"><div class="eyebrow">BETPRO AI · CENTRO DE OPERACIONES</div><h1>CEO HQ</h1><p class="muted">Mando, evidencia y decisiones. Sin métricas inventadas.</p><span class="${statusClass(model.overall)}">${escapeHtml(model.overall)}</span><div class="metrics"><div class="metric"><span class="muted">Revisiones pendientes</span><strong>${model.summary.pendingReview}</strong></div><div class="metric"><span class="muted">Recibos Telegram verificados</span><strong>${model.summary.verifiedReceipts}</strong></div><div class="metric"><span class="muted">X verificado</span><strong>${model.summary.xPostVerified?'SÍ':'NO'}</strong></div><div class="metric"><span class="muted">Nuevo gasto mensual</span><strong>${model.summary.proposedMonthlyEur.toFixed(2)} €</strong></div></div></section><section class="section"><h2>Bandeja del CEO</h2>${renderDecisions(model.decisions)}</section><section class="section"><h2>Departamentos</h2><div class="grid">${renderCards(model.departments)}</div></section><section class="section"><h2>Carriles de picks</h2><div class="grid">${renderCards(model.lanes)}</div></section><footer>Actualizado ${escapeHtml(model.generatedAt)} · Fuentes: ${model.sources.map(escapeHtml).join(' · ')}</footer></main><script type="application/json" id="ceo-hq-model">${data}</script></body></html>`;
}

export async function handleCeoHq(request,env={},dependencies={}){
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:HTML_HEADERS});
  const readPickStatus=dependencies.readPickStatus||(()=>({}));
  const readXStatus=dependencies.readXStatus||(()=>({}));
  const readCosts=dependencies.readCosts||(()=>({proposedMonthlyEur:0}));
  const [pickStatus,xStatus,costs]=await Promise.all([readPickStatus(env),readXStatus(env),readCosts(env)]);
  const model=buildCeoHqModel({pickStatus,xStatus,costs});
  return new Response(renderCeoHqHtml(model),{status:200,headers:HTML_HEADERS});
}

export{HTML_HEADERS,escapeHtml};