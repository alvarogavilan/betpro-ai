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
function normalizeTelegramItems(pickStatus={}){
  const source=pickStatus?.telegramReviewItems||pickStatus?.privateReviewItems||pickStatus?.privateReviewQueue||pickStatus?.privateReviewHandoff?.items||[];
  if(!Array.isArray(source))return[];
  return source.map((item,index)=>({
    id:clean(item?.id||item?.pickId||item?.candidateId)||`telegram-${index+1}`,
    title:clean(item?.title||item?.selection||item?.market||item?.eventName)||`Pieza ${index+1}`,
    destination:clean(item?.destination||item?.channel||item?.chatLabel)||'Destino no informado',
    status:clean(item?.status||item?.reviewStatus)||'PENDIENTE_REVISION',
    reason:clean(item?.reason||item?.blocker||item?.reviewReason)||'Pendiente de revisión humana',
    messageId:clean(item?.messageId||item?.receipt?.messageId)||null,
    createdAt:clean(item?.createdAt||item?.at)||null
  }));
}

export function buildCeoHqModel({pickStatus={},xStatus={},costs={},now=new Date()}={}){
  const lanes=pickStatus?.lanes||pickStatus?.pickLaneOperational||{};
  const prematch=lane(lanes?.prematch||{},'PREMATCH');
  const live=lane(lanes?.live||{},'LIVE');
  const combination=lane(lanes?.combination||{},'COMBINACIONES');
  const telegramItems=normalizeTelegramItems(pickStatus);
  const telegramCount=Math.max(telegramItems.length,number(pickStatus?.privateReviewSummary?.candidatesReceived||pickStatus?.telegramPendingReview||0));
  const verifiedReceipts=number(pickStatus?.privateReviewSummary?.verifiedReceipts||pickStatus?.verifiedReceipts);
  const pendingReview=prematch.ready+live.ready+combination.ready;
  const xPostId=clean(xStatus?.postId||xStatus?.latestPostId);
  const proposedCost=number(costs?.proposedMonthlyEur);
  const decisions=[];
  if(pendingReview>0)decisions.push({id:'PICK_REVIEW',title:`${pendingReview} candidato(s) requieren revisión humana`,risk:'HIGH',href:'/ceo?view=revisiones'});
  if(telegramCount>0)decisions.push({id:'TELEGRAM_REVIEW',title:`${telegramCount} pieza(s) de Telegram requieren revisión`,risk:'HIGH',href:'/ceo?view=telegram'});
  if(proposedCost>0)decisions.push({id:'COST_PROPOSAL',title:`Gasto propuesto: ${proposedCost.toFixed(2)} € al mes`,risk:'MEDIUM',href:'/ceo?view=costes'});
  const departments=[
    {id:'operaciones',name:'Picks y Operaciones',status:pendingReview>0?'DECISION_REQUIRED':'WATCH',detail:pendingReview>0?'Revisión humana pendiente':'Sin candidato real verificado'},
    {id:'telegram',name:'Telegram',status:telegramCount>0?'DECISION_REQUIRED':'WATCH',detail:telegramCount>0?`${telegramCount} pieza(s) a revisar`:'Sin piezas pendientes',href:'/ceo?view=telegram'},
    {id:'ingenieria',name:'CTO e Ingeniería',status:clean(pickStatus?.error)?'CRITICAL':'GREEN',detail:clean(pickStatus?.error)||'Sin incidencia productiva declarada'},
    {id:'marketing',name:'Marketing y Growth',status:xPostId?'GREEN':'WATCH',detail:xPostId?`Último post verificable: ${xPostId}`:'Sin postId real verificado'},
    {id:'costes',name:'Infraestructura y Costes',status:proposedCost>0?'DECISION_REQUIRED':'GREEN',detail:proposedCost>0?`${proposedCost.toFixed(2)} € al mes pendientes de decisión`:'Gasto nuevo recomendado: 0 €'},
    {id:'seguridad',name:'Seguridad y Gobierno',status:'GREEN',detail:'Dry-run, revisión humana y sin apuestas ni pagos automáticos'}
  ];
  const overall=departments.some(item=>item.status==='CRITICAL')?'CRITICAL':decisions.length?'DECISION_REQUIRED':departments.some(item=>item.status==='WATCH')?'WATCH':'GREEN';
  return {
    generatedAt:now.toISOString(),timezone:'Europe/Madrid',overall,
    summary:{pendingReview,telegramCount,verifiedReceipts,xPostVerified:Boolean(xPostId),proposedMonthlyEur:proposedCost},
    lanes:[prematch,live,combination],departments,decisions,telegramItems,
    safety:{humanReviewRequired:true,automaticBetting:false,automaticPayments:false,publicPickPublicationWithoutApproval:false},
    sources:['/api/operations/pick-status','/api/marketing/x/status']
  };
}

function statusLabel(value){return ({GREEN:'Operativo',WATCH:'En observación',DECISION_REQUIRED:'Requiere decisión',CRITICAL:'Crítico',HIGH:'Prioridad alta',MEDIUM:'Prioridad media'})[value]||clean(value);}
function statusClass(value){return `status ${clean(value).toLowerCase()}`;}
function renderNav(active){return `<nav class="tabs" aria-label="Secciones"><a class="${active==='inicio'?'active':''}" href="/ceo">Inicio</a><a class="${active==='revisiones'?'active':''}" href="/ceo?view=revisiones">Revisiones</a><a class="${active==='operaciones'?'active':''}" href="/ceo?view=operaciones">Operaciones</a><a class="${active==='telegram'?'active':''}" href="/ceo?view=telegram">Telegram</a></nav>`;}
function renderDecision(item){return `<a class="decision-link" href="${escapeHtml(item.href)}"><div><small>${escapeHtml(statusLabel(item.risk))}</small><h3>${escapeHtml(item.title)}</h3></div><span>Ver detalle →</span></a>`;}
function renderDepartment(item){const inner=`<div class="row"><div><small>${escapeHtml(statusLabel(item.status))}</small><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.detail)}</p></div><span class="${statusClass(item.status)}">${escapeHtml(statusLabel(item.status))}</span></div>`;return item.href?`<a class="department" href="${escapeHtml(item.href)}">${inner}<b>Entrar →</b></a>`:`<article class="department">${inner}</article>`;}
function renderTelegram(model){
  const count=model.summary.telegramCount;
  if(count===0)return '<section class="panel"><h2>Telegram</h2><div class="empty">No hay piezas pendientes de revisión.</div></section>';
  const items=model.telegramItems.length?model.telegramItems:Array.from({length:count},(_,index)=>({id:`telegram-${index+1}`,title:`Pieza ${index+1}`,destination:'Detalle no disponible en la fuente actual',status:'PENDIENTE_REVISION',reason:'El sistema solo ha informado del contador; falta exponer el contenido real.',messageId:null,createdAt:null}));
  return `<section class="panel"><div class="section-title"><div><small>COLA DE REVISIÓN</small><h2>Telegram · ${count}</h2></div><a href="/ceo">← Volver</a></div><div class="review-list">${items.map(item=>`<article class="review-item"><div class="row"><div><small>${escapeHtml(item.status)}</small><h3>${escapeHtml(item.title)}</h3></div><span class="status decision_required">Pendiente</span></div><dl><div><dt>Destino</dt><dd>${escapeHtml(item.destination)}</dd></div><div><dt>Motivo</dt><dd>${escapeHtml(item.reason)}</dd></div><div><dt>Recibo</dt><dd>${item.messageId?escapeHtml(item.messageId):'Sin messageId verificable'}</dd></div></dl><div class="actions"><button disabled>Aprobar</button><button disabled>Rechazar</button></div><small>Las decisiones se habilitarán tras autenticación y auditoría.</small></article>`).join('')}</div></section>`;
}
function renderHome(model){return `<section class="hero"><div><small>BETPRO AI · SEDE DEL CEO</small><h1>Centro de mando</h1><p>Decisiones, operaciones y comunicaciones separadas. Solo datos verificables.</p></div><span class="${statusClass(model.overall)}">${escapeHtml(statusLabel(model.overall))}</span></section><section class="kpis"><a href="/ceo?view=revisiones"><small>Revisiones de picks</small><strong>${model.summary.pendingReview}</strong><span>Ver cola →</span></a><a href="/ceo?view=telegram"><small>Telegram a revisar</small><strong>${model.summary.telegramCount}</strong><span>Ver piezas →</span></a><article><small>Recibos verificados</small><strong>${model.summary.verifiedReceipts}</strong><span>Telegram</span></article><article><small>Nuevo gasto mensual</small><strong>${model.summary.proposedMonthlyEur.toFixed(2)} €</strong><span>Gobernado</span></article></section><section class="layout"><div class="panel"><div class="section-title"><div><small>PRIORIDAD</small><h2>Bandeja del CEO</h2></div></div>${model.decisions.length?model.decisions.map(renderDecision).join(''):'<div class="empty">No hay decisiones pendientes.</div>'}</div><div class="panel"><div class="section-title"><div><small>ORGANIZACIÓN</small><h2>Áreas</h2></div></div><div class="departments">${model.departments.map(renderDepartment).join('')}</div></div></section>`;}
function renderOperations(model){return `<section class="panel"><div class="section-title"><div><small>PIPELINE</small><h2>Operaciones</h2></div><a href="/ceo">← Volver</a></div><div class="lanes">${model.lanes.map(item=>`<article><div class="row"><h3>${escapeHtml(item.name)}</h3><span class="${statusClass(item.status)}">${escapeHtml(statusLabel(item.status))}</span></div><strong>${item.ready}</strong><p>${escapeHtml(item.blocker)}</p></article>`).join('')}</div></section>`;}

export function renderCeoHqHtml(model,{view='inicio'}={}){
  const active=['telegram','operaciones','revisiones'].includes(view)?view:'inicio';
  const content=active==='telegram'?renderTelegram(model):active==='operaciones'||active==='revisiones'?renderOperations(model):renderHome(model);
  const data=JSON.stringify(model).replace(/</g,'\\u003c');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>BetPro AI · CEO HQ</title><style>
  :root{color-scheme:dark;--bg:#071019;--panel:#0d1823;--panel2:#111f2d;--line:#22364a;--text:#f6f8fb;--muted:#91a2b6;--accent:#65d1ff;--green:#54df9b;--watch:#f7c95c;--critical:#ff7070;--decision:#b69cff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#10283a 0,#071019 38%);color:var(--text);font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}a{color:inherit;text-decoration:none}main{max-width:1180px;margin:auto;padding:18px 14px 90px}.topbar{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}.brand{font-weight:900;letter-spacing:.08em}.tabs{display:flex;gap:8px;overflow:auto;padding:4px 0 14px}.tabs a{padding:10px 14px;border:1px solid var(--line);border-radius:999px;color:var(--muted);white-space:nowrap}.tabs a.active{background:var(--text);color:#071019}.hero,.panel{background:rgba(13,24,35,.94);border:1px solid var(--line);border-radius:24px;padding:22px}.hero{display:flex;justify-content:space-between;gap:18px;align-items:flex-start}.hero h1{font-size:clamp(2rem,7vw,4rem);margin:.25rem 0}.hero p,.department p{color:var(--muted);margin:.4rem 0}.hero small,.section-title small,.review-item small,.decision-link small{color:var(--accent);font-weight:800;letter-spacing:.09em}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:14px 0}.kpis>*{background:var(--panel2);border:1px solid var(--line);border-radius:18px;padding:16px}.kpis strong{display:block;font-size:2rem;margin:6px 0}.kpis span{color:var(--muted);font-size:.85rem}.layout{display:grid;grid-template-columns:.9fr 1.4fr;gap:14px}.section-title,.row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.section-title h2,.department h3,.decision-link h3,.review-item h3{margin:.2rem 0}.decision-link,.department,.review-item,.lanes article{display:block;background:var(--panel2);border:1px solid var(--line);border-radius:18px;padding:16px;margin-top:10px}.decision-link{display:flex;align-items:center;justify-content:space-between;gap:14px}.decision-link:hover,.department[href]:hover{border-color:var(--accent)}.department b{display:block;margin-top:12px;color:var(--accent)}.status{font-size:.7rem;font-weight:900;padding:6px 9px;border:1px solid currentColor;border-radius:999px;white-space:nowrap}.green{color:var(--green)}.watch,.medium{color:var(--watch)}.critical,.high{color:var(--critical)}.decision_required{color:var(--decision)}.review-list,.lanes{display:grid;gap:12px}.review-list{grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}.lanes{grid-template-columns:repeat(3,1fr)}.lanes strong{font-size:2.4rem}.review-item dl{margin:14px 0}.review-item dl div{padding:9px 0;border-top:1px solid var(--line)}dt{color:var(--muted);font-size:.75rem}dd{margin:3px 0 0}.actions{display:flex;gap:8px;margin:12px 0}button{padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:#15283a;color:var(--muted);font-weight:800}.empty{padding:22px;color:var(--muted);text-align:center}footer{margin-top:24px;color:var(--muted);font-size:.8rem}@media(max-width:760px){main{padding:12px 12px 78px}.hero{display:block}.hero>.status{display:inline-block;margin-top:10px}.kpis{grid-template-columns:1fr 1fr}.layout{grid-template-columns:1fr}.lanes{grid-template-columns:1fr}.panel{padding:16px}}@media(max-width:390px){.kpis{grid-template-columns:1fr}.topbar{align-items:flex-start}}
  </style></head><body><main><div class="topbar"><div class="brand">BETPRO AI</div><span class="${statusClass(model.overall)}">${escapeHtml(statusLabel(model.overall))}</span></div>${renderNav(active)}${content}<footer>Actualizado ${escapeHtml(model.generatedAt)} · Modo seguro de lectura</footer></main><script type="application/json" id="ceo-hq-model">${data}</script></body></html>`;
}

export async function handleCeoHq(request,env={},dependencies={}){
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:HTML_HEADERS});
  const readPickStatus=dependencies.readPickStatus||(()=>({}));
  const readXStatus=dependencies.readXStatus||(()=>({}));
  const readCosts=dependencies.readCosts||(()=>({proposedMonthlyEur:0}));
  const [pickStatus,xStatus,costs]=await Promise.all([readPickStatus(env),readXStatus(env),readCosts(env)]);
  const model=buildCeoHqModel({pickStatus,xStatus,costs});
  const view=clean(new URL(request.url).searchParams.get('view')).toLowerCase()||'inicio';
  return new Response(renderCeoHqHtml(model,{view}),{status:200,headers:HTML_HEADERS});
}

export{HTML_HEADERS,escapeHtml};
