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
    messageId:clean(item?.messageId||item?.receipt?.messageId)||null
  }));
}

export function buildCeoHqModel({pickStatus={},xStatus={},costs={},now=new Date()}={}){
  const lanes=pickStatus?.lanes||pickStatus?.pickLaneOperational||pickStatus?.pickLanes||{};
  const prematch=lane(lanes?.prematch||{},'PREMATCH');
  const live=lane(lanes?.live||{},'LIVE');
  const combination=lane(lanes?.combination||{},'COMBINACIONES');
  const telegramItems=normalizeTelegramItems(pickStatus);
  const telegramCount=Math.max(telegramItems.length,number(pickStatus?.privateReviewSummary?.candidatesReceived||pickStatus?.telegramPendingReview||0));
  const verifiedReceipts=number(pickStatus?.privateReviewSummary?.verifiedReceipts||pickStatus?.verifiedReceipts);
  const pendingReview=prematch.ready+live.ready+combination.ready;
  const xPostId=clean(xStatus?.postId||xStatus?.latestPostId);
  const proposedCost=number(costs?.proposedMonthlyEur);
  const attention=[];
  if(pendingReview>0)attention.push({title:`${pendingReview} candidato(s) de picks pendientes`,detail:'Revisión humana obligatoria antes de cualquier publicación.',risk:'HIGH'});
  if(telegramCount>0)attention.push({title:`${telegramCount} pieza(s) de Telegram pendientes`,detail:'Contenido disponible dentro del bloque desplegable de comunicaciones.',risk:'HIGH'});
  if(proposedCost>0)attention.push({title:`Gasto propuesto: ${proposedCost.toFixed(2)} € al mes`,detail:'No se ejecutará sin decisión expresa del CEO.',risk:'MEDIUM'});
  const overall=clean(pickStatus?.error)?'CRITICAL':attention.length?'DECISION_REQUIRED':([prematch,live,combination].some(item=>item.status==='WATCH')?'WATCH':'GREEN');
  return {
    generatedAt:now.toISOString(),timezone:'Europe/Madrid',overall,
    summary:{pendingReview,telegramCount,verifiedReceipts,xPostVerified:Boolean(xPostId),proposedMonthlyEur:proposedCost},
    lanes:[prematch,live,combination],telegramItems,attention,
    engineering:{status:clean(pickStatus?.error)?'CRITICAL':'GREEN',detail:clean(pickStatus?.error)||'Sin incidencia productiva declarada por las fuentes actuales'},
    marketing:{status:xPostId?'GREEN':'WATCH',detail:xPostId?`Último post verificable: ${xPostId}`:'Sin postId real verificado'},
    safety:{humanReviewRequired:true,automaticBetting:false,automaticPayments:false,publicPickPublicationWithoutApproval:false},
    sources:['/api/operations/pick-status','/api/marketing/x/status']
  };
}

function statusLabel(value){return ({GREEN:'Operativo',WATCH:'En observación',DECISION_REQUIRED:'Requiere atención',CRITICAL:'Crítico',HIGH:'Prioridad alta',MEDIUM:'Prioridad media'})[value]||clean(value);}
function statusClass(value){return `status ${clean(value).toLowerCase()}`;}
function renderAttention(items){return items.length?items.map(item=>`<article class="attention"><div><small>${escapeHtml(statusLabel(item.risk))}</small><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p></div><span class="${statusClass(item.risk)}">${escapeHtml(statusLabel(item.risk))}</span></article>`).join(''):'<div class="empty">No hay decisiones pendientes en este momento.</div>';}
function renderTelegram(model){
  const count=model.summary.telegramCount;
  if(count===0)return '<div class="empty">No hay piezas de Telegram pendientes.</div>';
  const items=model.telegramItems.length?model.telegramItems:Array.from({length:count},(_,index)=>({title:`Pieza ${index+1}`,destination:'Detalle aún no expuesto por la fuente',status:'PENDIENTE_REVISION',reason:'Solo existe el contador agregado; no se inventan datos.',messageId:null}));
  return `<div class="review-list">${items.map(item=>`<article class="review-item"><div class="row"><div><small>${escapeHtml(item.status)}</small><h3>${escapeHtml(item.title)}</h3></div><span class="status decision_required">Pendiente</span></div><dl><div><dt>Destino</dt><dd>${escapeHtml(item.destination)}</dd></div><div><dt>Motivo</dt><dd>${escapeHtml(item.reason)}</dd></div><div><dt>Recibo</dt><dd>${item.messageId?escapeHtml(item.messageId):'Sin messageId verificable'}</dd></div></dl><div class="actions"><button disabled>Aprobar</button><button disabled>Rechazar</button></div></article>`).join('')}</div>`;
}
function renderLane(item){return `<article class="lane"><div class="row"><h3>${escapeHtml(item.name)}</h3><span class="${statusClass(item.status)}">${escapeHtml(statusLabel(item.status))}</span></div><strong>${item.ready}</strong><p>${escapeHtml(item.blocker)}</p></article>`;}

export function renderCeoHqHtml(model){
  const data=JSON.stringify(model).replace(/</g,'\\u003c');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>BetPro AI · CEO HQ</title><style>
  :root{color-scheme:dark;--bg:#06101a;--panel:#0d1823;--panel2:#122131;--line:#24394e;--text:#f6f8fb;--muted:#93a5b8;--accent:#62d0ff;--green:#55dfa0;--watch:#f6c85d;--critical:#ff7373;--decision:#b89dff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#15344b 0,#06101a 35%);color:var(--text);font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:1120px;margin:auto;padding:18px 14px 90px}.topbar,.row,.hero,.section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}.brand{font-weight:900;letter-spacing:.1em}.hero,.panel{background:rgba(13,24,35,.96);border:1px solid var(--line);border-radius:24px;padding:22px}.hero{margin-top:14px}.hero h1{font-size:clamp(2rem,8vw,4.2rem);margin:.25rem 0}.hero p,.attention p,.lane p{color:var(--muted)}small{color:var(--accent);font-weight:800;letter-spacing:.08em}.status{font-size:.7rem;font-weight:900;padding:6px 9px;border:1px solid currentColor;border-radius:999px;white-space:nowrap}.green{color:var(--green)}.watch,.medium{color:var(--watch)}.critical,.high{color:var(--critical)}.decision_required{color:var(--decision)}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:14px 0}.kpis article{background:var(--panel2);border:1px solid var(--line);border-radius:18px;padding:16px}.kpis strong{display:block;font-size:2rem;margin:6px 0}.kpis span{color:var(--muted);font-size:.84rem}.workspace{display:grid;grid-template-columns:.95fr 1.45fr;gap:14px}.panel{margin-bottom:14px}.panel h2,.attention h3,.review-item h3,.lane h3{margin:.2rem 0}.attention,.review-item,.lane,.system-card{background:var(--panel2);border:1px solid var(--line);border-radius:18px;padding:16px;margin-top:10px}.attention{display:flex;justify-content:space-between;gap:14px}.lanes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.lane strong{font-size:2.2rem}.system-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.system-card p{color:var(--muted)}details{border-top:1px solid var(--line);margin-top:16px;padding-top:14px}summary{cursor:pointer;font-weight:900;padding:8px 0}.review-list{display:grid;gap:10px}.review-item dl{margin:12px 0}.review-item dl div{padding:8px 0;border-top:1px solid var(--line)}dt{color:var(--muted);font-size:.75rem}dd{margin:3px 0 0}.actions{display:flex;gap:8px}button{padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:#172b3e;color:var(--muted);font-weight:800}.empty{padding:20px;color:var(--muted);text-align:center}footer{margin-top:20px;color:var(--muted);font-size:.8rem}@media(max-width:760px){main{padding:12px 12px 80px}.hero{display:block}.hero>.status{display:inline-block;margin-top:10px}.kpis{grid-template-columns:1fr 1fr}.workspace{grid-template-columns:1fr}.lanes,.system-grid{grid-template-columns:1fr}.panel{padding:16px}.attention{display:block}.attention>.status{display:inline-block;margin-top:8px}}
  </style></head><body><main><div class="topbar"><div class="brand">BETPRO AI</div><span class="${statusClass(model.overall)}">${escapeHtml(statusLabel(model.overall))}</span></div><section class="hero"><div><small>SEDE DEL CEO · VERSIÓN EN CONSTRUCCIÓN</small><h1>Centro de mando</h1><p>Una sola pantalla para entender qué requiere atención, cómo está el pipeline y qué comunicaciones esperan revisión.</p></div><span class="${statusClass(model.overall)}">${escapeHtml(statusLabel(model.overall))}</span></section><section class="kpis"><article><small>Picks a revisar</small><strong>${model.summary.pendingReview}</strong><span>Revisión humana</span></article><article><small>Telegram pendiente</small><strong>${model.summary.telegramCount}</strong><span>Piezas detectadas</span></article><article><small>Recibos verificados</small><strong>${model.summary.verifiedReceipts}</strong><span>Evidencia real</span></article><article><small>Gasto nuevo</small><strong>${model.summary.proposedMonthlyEur.toFixed(2)} €</strong><span>Sin aprobación automática</span></article></section><section class="workspace"><div><section class="panel"><div class="section-head"><div><small>PRIORIDAD</small><h2>Bandeja del CEO</h2></div></div>${renderAttention(model.attention)}</section><section class="panel"><div class="section-head"><div><small>SISTEMA</small><h2>Estado ejecutivo</h2></div></div><div class="system-grid"><article class="system-card"><span class="${statusClass(model.engineering.status)}">${escapeHtml(statusLabel(model.engineering.status))}</span><h3>Ingeniería</h3><p>${escapeHtml(model.engineering.detail)}</p></article><article class="system-card"><span class="${statusClass(model.marketing.status)}">${escapeHtml(statusLabel(model.marketing.status))}</span><h3>Marketing</h3><p>${escapeHtml(model.marketing.detail)}</p></article></div></section></div><div><section class="panel"><div class="section-head"><div><small>OPERACIONES</small><h2>Pipeline de picks</h2></div></div><div class="lanes">${model.lanes.map(renderLane).join('')}</div></section><section class="panel"><div class="section-head"><div><small>COMUNICACIONES</small><h2>Telegram · ${model.summary.telegramCount}</h2></div><span class="status ${model.summary.telegramCount?'decision_required':'green'}">${model.summary.telegramCount?'Pendiente':'Sin pendientes'}</span></div><details ${model.summary.telegramCount?'open':''}><summary>Ver piezas detectadas</summary>${renderTelegram(model)}</details></section></div></section><footer>Actualizado ${escapeHtml(model.generatedAt)} · Modo seguro de lectura · Apuestas y pagos automáticos desactivados</footer></main><script type="application/json" id="ceo-hq-model">${data}</script></body></html>`;
}

export async function handleCeoHq(request,env={},dependencies={}){
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:HTML_HEADERS});
  const readPickStatus=dependencies.readPickStatus||(()=>({}));
  const readXStatus=dependencies.readXStatus||(()=>({}));
  const readCosts=dependencies.readCosts||(()=>({proposedMonthlyEur:0}));
  const [pickStatus,xStatus,costs]=await Promise.all([readPickStatus(env),readXStatus(env),readCosts(env)]);
  return new Response(renderCeoHqHtml(buildCeoHqModel({pickStatus,xStatus,costs})),{status:200,headers:HTML_HEADERS});
}

export{HTML_HEADERS,escapeHtml};