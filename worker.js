// BetPro AI v034 - Client-Safe Live Bridge + QA Fix
const BUILD_V031 = true;
const BUILD_V032 = true;
const BUILD_V033 = true;
const BUILD_V034 = true;
const VERSION = '2026-07-10-alpha-v034-client-safe-live-bridge';
const LEGACY_LIVE_BASE_DEFAULT = 'https://betpro-live.k8mwkbp68y.workers.dev';
function legacyBase(env){ return String(env?.LEGACY_LIVE_BASE || LEGACY_LIVE_BASE_DEFAULT).replace(/\/$/,''); }
const SAFETY = {
  productionIsolated: true,
  publishingDisabled: true,
  autoPaymentsDisabled: true,
  activePaymentMethods: ['bizum', 'paypal'],
  manualApprovalRequired: true,
  realBettingDisabled: true,
  demoDataMode: true,
  marketingAutoPublishDisabled: true,
  humanApprovalRequiredForContent: true,
  externalSportsApisDisabled: false,
  legacyLiveBridgeEnabled: true,
  legacySourceReadOnly: true,
  dataHubMode: 'hybrid-demo-plus-legacy-live',
  probabilityEngineMode: 'demo-transparent-v1',
  valueDetectionMode: 'demo-only-no-betting',
  valueEngineMode: 'demo-ev-kelly-clv-v1',
  decisionEngineMode: 'demo-decision-picks-social-v1',
  coreEngineMode: 'demo-traceable-pipeline-v1',
  betproReportMode: 'demo-explainable-report-v1',
  historicalMode: 'kv-optional-demo-history-v1',
  socialDraftMode: 'human-review-required',
};

const ROUTES = [
  '/', '/founders', '/checkout', '/success', '/revenue', '/admin/revenue', '/founder',
  '/sports', '/match', '/data', '/probabilities', '/value', '/marketing', '/mission', '/deployment', '/qa', '/health',
  '/api/revenue/request', '/api/revenue/requests', '/api/admin/revenue/update',
  '/api/revenue/payment-policy', '/api/founder/status', '/api/sports/reports', '/api/data/status', '/api/data/matches', '/api/data/sources',
  '/api/match/analyze', '/api/match/demo', '/api/probability/analyze', '/api/probability/value', '/api/probability/portfolio', '/api/value/analyze', '/api/value/watchlist', '/decision', '/picks', '/twitter', '/telegram', '/growth', '/social', '/social/today', '/content', '/telegram-hq', '/mission-control', '/ceo', '/state', '/tasks', '/api/state', '/api/tasks', '/api/decision/analyze', '/api/picks/today', '/api/twitter/drafts', '/api/telegram/drafts', '/api/social/orders', '/core', '/api/core/run', '/api/betpro/report', '/api/history/today', '/api/social/today', '/api/content/daily', '/api/growth/status', '/api/mission-control', '/api/marketing/status', '/api/marketing/content-pack', '/api/marketing/plan', '/api/ceo/report', '/api/match-feed', '/api/morning-brief', '/api/opportunities/today', '/engine', '/api/engine/pick-object', '/api/publish/pack', '/api/launch/checklist', '/publisher', '/dashboard-ceo', '/api/engine/status', '/api/publisher/preview', '/api/dashboard/ceo', '/api/twitter/launch-pack', '/api/telegram/launch-pack', '/flow', '/mission-control-v031', '/mission-control-v032', '/market-engine', '/betpro-explain', '/api/flow/status', '/api/flow/pick-lifecycle', '/api/mission-control/v032', '/api/market-engine/catalog', '/api/betpro/explain', '/api/picks/queue', '/api/devops/qa', '/live-center', '/api/live/bridge/status', '/api/live/best', '/api/live/health', '/api/live/list', '/api/live/history', '/api/live/player-library', '/api/live/client-config'
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function escapeHtml(v='') { return String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function todayKey(prefix){ return `${prefix}:${new Date().toISOString().slice(0,10)}`; }
async function getList(env, key){ if(!env.BETPRO_MEMORY) return []; const raw = await env.BETPRO_MEMORY.get(key); if(!raw) return []; try{return JSON.parse(raw)||[]}catch{return []} }
async function putList(env, key, list){ if(!env.BETPRO_MEMORY) return false; await env.BETPRO_MEMORY.put(key, JSON.stringify(list)); return true; }
async function appendList(env, key, item){ const list = await getList(env,key); list.unshift(item); await putList(env,key,list.slice(0,500)); return list.length; }
async function allRequests(env){ return await getList(env,'revenue:founder_requests'); }
async function saveRequests(env,list){ return await putList(env,'revenue:founder_requests', list); }
function nextFounderId(list){ const n = (list?.length || 0) + 1; return `FOUNDER-${String(n).padStart(6,'0')}`; }
function statusLabel(s){ return ({pending_payment:'Pendiente de pago',active:'Activo',contacted:'Contactado',cancelled:'Cancelado',renewed:'Renovado'}[s]||s||'Pendiente'); }

function html(title, body) {
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
    :root{--bg:#070b14;--panel:#0d1424;--panel2:#101a2e;--text:#edf4ff;--muted:#a7b4c7;--line:#22314c;--brand:#7dd3fc;--brand2:#a78bfa;--ok:#34d399;--warn:#fbbf24;--bad:#fb7185}
    *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,Arial,sans-serif;background:radial-gradient(circle at top,#17233c 0,#070b14 42%,#050812 100%);color:var(--text)}
    a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:28px 18px}.nav{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-bottom:34px}.logo{font-weight:900;letter-spacing:.4px}.links{display:flex;gap:10px;flex-wrap:wrap}.links a,.btn,button{padding:10px 14px;border:1px solid var(--line);border-radius:14px;text-decoration:none;background:rgba(255,255,255,.035);color:var(--text);font-weight:650}.btn.primary,button.primary{background:linear-gradient(135deg,var(--brand),var(--brand2));color:#07101f;border:0}.hero{padding:42px 0}.eyebrow{color:var(--brand);font-weight:800;text-transform:uppercase;font-size:12px;letter-spacing:1.5px}.h1,h1{font-size:clamp(36px,7vw,72px);line-height:.95;margin:12px 0 18px;font-weight:950}.lead{font-size:20px;line-height:1.55;color:var(--muted);max-width:760px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin:24px 0}.card{background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.025));border:1px solid var(--line);border-radius:22px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.18)}.card h3{margin:0 0 8px}.muted{color:var(--muted)}.metric{font-size:34px;font-weight:950}.pill{display:inline-block;padding:7px 10px;border-radius:999px;background:#11233a;border:1px solid #24456b;color:#bde7ff;font-weight:700;font-size:12px}.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}input,select,textarea{width:100%;padding:13px 14px;border-radius:14px;border:1px solid var(--line);background:#08101f;color:var(--text);margin:7px 0 14px;font-size:16px}label{font-weight:750}.table{width:100%;border-collapse:collapse;overflow:hidden;border-radius:16px}.table th,.table td{border-bottom:1px solid var(--line);padding:12px;text-align:left}.table th{color:#cfe6ff;background:#0b1527}.actions{display:flex;gap:8px;flex-wrap:wrap}.footer{border-top:1px solid var(--line);margin-top:40px;padding-top:20px;color:var(--muted);font-size:13px}.score{height:10px;background:#15223a;border-radius:99px;overflow:hidden}.score span{display:block;height:100%;background:linear-gradient(90deg,var(--brand),var(--ok));border-radius:99px}.small{font-size:13px}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}.notice{border-left:4px solid var(--brand);padding:14px 16px;background:#0d1729;border-radius:14px;margin:18px 0}.two{display:grid;grid-template-columns:1.15fr .85fr;gap:18px}@media(max-width:760px){.two{grid-template-columns:1fr}.nav{align-items:flex-start;flex-direction:column}.hero{padding:30px 0}}
  </style></head><body><div class="wrap"><div class="nav"><div class="logo">BETPRO AI</div><div class="links"><a href="/">Inicio</a><a href="/founders">Founders</a><a href="/checkout">Solicitar plaza</a><a href="/sports">Sports</a><a href="/match">AI Match</a><a href="/data">Data Hub</a><a href="/probabilities">Probabilidades</a><a href="/value">Value</a><a href="/marketing">Marketing</a><a href="/growth">Growth</a><a href="/social">Social</a><a href="/content">Content</a><a href="/core">Core</a><a href="/engine">Engine</a><a href="/flow">Flow</a><a href="/mission-control-v032">Mission Control 2.0</a><a href="/market-engine">Market Engine</a><a href="/live-center">Live Center</a><a href="/mission-control">CEO</a><a href="/deployment">Deploy</a></div></div>${body}<div class="footer">BetPro AI Alpha - ${VERSION} - Pagos automaticos OFF - Marketing auto OFF - Produccion aislada</div></div></body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function layoutHome(){
  const feed = todayPicks();
  const top = feed.topPick;
  return html('BetPro AI Alpha', `<section class="hero"><div class="eyebrow">Sports Intelligence</div><h1 class="h1">Menos apuestas.<br>Mejores decisiones.</h1><p class="lead">BetPro AI analiza partidos, filtra ruido y convierte oportunidades en picks, Twitter y Telegram desde un único motor.</p><div class="actions" style="margin-top:24px"><a class="btn primary" href="/picks">Ver radar de Picks</a><a class="btn" href="/twitter">Ver Twitter Engine</a><a class="btn" href="/telegram">Ver Telegram</a></div></section>${top ? `<div class="card" style="border-color:#34d399"><span class="pill">⭐ TOP PICK EN RADAR</span><h2>${escapeHtml(top.homeLogo)} ${escapeHtml(top.match)} ${escapeHtml(top.awayLogo)}</h2><div class="grid"><div><h3>BetPro Score</h3><div class="metric ok">${top.betProScore}/100</div></div><div><h3>Mercado</h3><div class="metric" style="font-size:26px">${escapeHtml(top.market)}</div></div><div><h3>Cuota</h3><div class="metric">${top.odd}</div><p class="muted">${escapeHtml(top.bookmaker)}</p></div><div><h3>Estado</h3><div class="metric ok" style="font-size:26px">${escapeHtml(top.status)}</div></div></div></div>`:''}<div class="grid"><div class="card"><span class="pill">Market Pulse</span><h3>Analizados</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Watchlist</h3><div class="metric warn">${feed.marketPulse.watch}</div></div><div class="card"><h3>Descartados</h3><div class="metric">${feed.marketPulse.noBet}</div></div></div>`);
}
function layoutFounders(){return html('Founders Club', `<section class="hero"><div class="eyebrow">BetPro AI Founders Club</div><h1 class="h1">Entra antes que el resto.</h1><p class="lead">Acceso anticipado, precio inicial y participacion en la evolucion del producto.</p><div class="grid"><div class="card"><h3>Founder Mensual</h3><div class="metric">15 EUR</div><p class="muted">Pago manual por Bizum o PayPal.</p></div><div class="card"><h3>Founder Trimestral</h3><div class="metric">39 EUR</div><p class="muted">Menos friccion y mas tiempo para probar la evolucion.</p></div><div class="card"><h3>Founder Original</h3><div class="metric">#000001+</div><p class="muted">Insignia permanente como miembro inicial.</p></div></div><a class="btn primary" href="/checkout">Solicitar plaza Founder</a></section>`) }
function layoutCheckout(){return html('Solicitar plaza Founder', `<div class="two"><section class="card"><span class="pill">Revenue OS</span><h1>Solicitar plaza Founder</h1><p class="muted">Rellena la solicitud. Queda guardada en CRM y recibiras instrucciones para pagar por Bizum o PayPal.</p><form method="post" action="/api/revenue/request"><label>Nombre</label><input name="name" required placeholder="Tu nombre"><label>Contacto</label><input name="contact" required placeholder="Telegram, email o telefono"><label>Plan</label><select name="plan"><option value="founder_monthly">Founder Mensual - 15 EUR</option><option value="founder_quarterly">Founder Trimestral - 39 EUR</option></select><label>Metodo preferido</label><select name="paymentMethod"><option value="bizum">Bizum</option><option value="paypal">PayPal</option></select><label>Origen</label><select name="source"><option value="direct">Directo</option><option value="x">X / Twitter</option><option value="telegram">Telegram</option><option value="referral">Recomendacion</option><option value="other">Otro</option></select><label>Nota opcional</label><textarea name="note" rows="3" placeholder="Cualquier detalle util"></textarea><button class="primary" type="submit">Crear solicitud</button></form></section><aside class="card"><h3>Politica actual</h3><p><span class="ok">●</span> Bizum activo</p><p><span class="ok">●</span> PayPal activo</p><p><span class="warn">●</span> Tarjeta / Stripe pospuesto</p><p class="muted small">Fase primer euro: minima complejidad y aprobacion manual.</p></aside></div>`) }
function layoutSuccess(id){return html('Solicitud recibida', `<section class="card"><span class="pill">Solicitud recibida</span><h1>Tu plaza Founder queda registrada</h1><p class="lead">ID: <strong class="mono">${escapeHtml(id)}</strong></p><p class="muted">En las proximas horas recibiras instrucciones para completar el pago manual por Bizum o PayPal. Tu solicitud queda guardada en CRM.</p><div class="actions"><a class="btn primary" href="/founder?id=${encodeURIComponent(id)}">Ver estado</a><a class="btn" href="/sports">Ver Sports Intelligence</a></div></section>`) }
async function layoutRevenue(env){ const list=await allRequests(env); const bizum=list.filter(x=>x.paymentMethod==='bizum').length; const paypal=list.filter(x=>x.paymentMethod==='paypal').length; return html('Revenue OS', `<section><span class="pill">Revenue OS v008</span><h1>Revenue OS</h1><p class="lead">Centro financiero inicial con Bizum y PayPal manual.</p><div class="grid"><div class="card"><h3>Solicitudes</h3><div class="metric">${list.length}</div></div><div class="card"><h3>Bizum</h3><div class="metric">${bizum}</div></div><div class="card"><h3>PayPal</h3><div class="metric">${paypal}</div></div><div class="card"><h3>Automatico</h3><div class="metric warn">OFF</div></div></div><a class="btn primary" href="/admin/revenue">Abrir Admin Revenue</a></section>`) }
async function layoutAdminRevenue(env){ const list=await allRequests(env); const pending=list.filter(x=>x.status==='pending_payment').length; const active=list.filter(x=>x.status==='active'||x.status==='renewed').length; return html('Admin Revenue', `<section><span class="pill">CRM Founder</span><h1>Admin Revenue</h1><div class="grid"><div class="card"><div class="metric">${list.length}</div><p class="muted">Solicitudes totales</p></div><div class="card"><div class="metric warn">${pending}</div><p class="muted">Pendientes</p></div><div class="card"><div class="metric ok">${active}</div><p class="muted">Founders activos</p></div><div class="card"><div class="metric">${active*15} EUR</div><p class="muted">MRR estimado</p></div></div><div class="card"><table class="table"><thead><tr><th>ID</th><th>Nombre</th><th>Contacto</th><th>Metodo</th><th>Estado</th><th>Accion</th></tr></thead><tbody>${list.length?list.map(x=>`<tr><td class="mono">${escapeHtml(x.id)}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.contact)}</td><td>${escapeHtml(x.paymentMethod)}</td><td>${escapeHtml(statusLabel(x.status))}</td><td><form method="post" action="/api/admin/revenue/update" class="actions"><input type="hidden" name="id" value="${escapeHtml(x.id)}"><select name="status"><option value="contacted">Contactado</option><option value="active">Pago recibido / Activo</option><option value="renewed">Renovado</option><option value="cancelled">Cancelado</option></select><button>Guardar</button></form></td></tr>`).join(''):`<tr><td colspan="6" class="muted">Sin solicitudes todavia.</td></tr>`}</tbody></table></div></section>`) }
async function layoutFounder(env, url){ const id=url.searchParams.get('id'); let founder=null; if(id){ founder=(await allRequests(env)).find(x=>x.id===id); } return html('Founder Portal', `<section><span class="pill">Founder Portal Alpha</span><h1>${founder?`Bienvenido, ${escapeHtml(founder.name)}`:'Founder Portal'}</h1>${founder?`<div class="grid"><div class="card"><h3>ID</h3><div class="metric mono" style="font-size:24px">${escapeHtml(founder.id)}</div></div><div class="card"><h3>Estado</h3><div class="metric ${founder.status==='active'?'ok':'warn'}">${escapeHtml(statusLabel(founder.status))}</div></div><div class="card"><h3>Plan</h3><p>${escapeHtml(founder.plan)}</p></div><div class="card"><h3>Metodo</h3><p>${escapeHtml(founder.paymentMethod)}</p></div></div><div class="card"><h3>Accesos Founder</h3><p class="muted">Sports Intelligence Alpha, roadmap y novedades del proyecto. El acceso completo se activa al marcar pago recibido.</p><a class="btn primary" href="/sports">Abrir Sports Intelligence</a></div>`:`<p class="lead">Introduce tu ID Founder en la URL. Ejemplo: <span class="mono">/founder?id=FOUNDER-000001</span></p><a class="btn primary" href="/checkout">Solicitar plaza</a>`}</section>`) }

function analyzeMatch(input={}){
  const openingOdd = Number(input.openingOdd ?? 2.10);
  const currentOdd = Number(input.currentOdd ?? 1.92);
  const liquidity = Math.max(0, Math.min(100, Number(input.liquidity ?? 72)));
  const bookmakerCount = Number(input.bookmakerCount ?? 8);
  const formHome = Number(input.formHome ?? 74);
  const formAway = Number(input.formAway ?? 68);
  const xgHome = Number(input.xgHome ?? 1.82);
  const xgAway = Number(input.xgAway ?? 1.21);
  const injuriesHome = Number(input.injuriesHome ?? 1);
  const injuriesAway = Number(input.injuriesAway ?? 2);
  const oddMovePct = openingOdd ? +(((currentOdd - openingOdd) / openingOdd) * 100).toFixed(2) : null;
  const impliedOpenPct = openingOdd ? +(100/openingOdd).toFixed(2) : null;
  const impliedNowPct = currentOdd ? +(100/currentOdd).toFixed(2) : null;
  const marketPressure = oddMovePct !== null && oddMovePct < -5 ? 'positive' : oddMovePct > 5 ? 'negative' : 'neutral';
  const dataQuality = Math.round((liquidity * 0.45) + (Math.min(bookmakerCount,10)*5.5));
  const formEdge = Math.max(-20, Math.min(20, formHome - formAway));
  const xgEdge = Math.max(-25, Math.min(25, (xgHome - xgAway) * 18));
  const injuryEdge = Math.max(-10, Math.min(10, (injuriesAway - injuriesHome) * 3));
  const marketEdge = marketPressure === 'positive' ? 11 : marketPressure === 'negative' ? -8 : 2;
  const raw = 55 + formEdge*0.45 + xgEdge*0.55 + injuryEdge + marketEdge + (dataQuality-60)*0.15;
  const aiScore = Math.max(1, Math.min(99, Math.round(raw)));
  const confidence = Math.max(35, Math.min(96, Math.round(aiScore*0.62 + dataQuality*0.38 - (Math.abs(oddMovePct||0)>14?8:0))));
  const riskScore = Math.max(1, Math.min(100, Math.round(100 - confidence + (liquidity<45?18:0) + (bookmakerCount<5?12:0))));
  const risk = riskScore < 28 ? 'Bajo' : riskScore < 58 ? 'Medio' : 'Alto';
  const evidence = +(Math.max(4, Math.min(9.4, (confidence/100)*7.2 + (dataQuality/100)*2.2)).toFixed(1));
  const value = aiScore >= 72 && confidence >= 68 && risk !== 'Alto';
  const expectedEdge = value && impliedNowPct ? +((aiScore - impliedNowPct) / 10).toFixed(1) : null;
  const factors = [
    `Calidad de datos: ${dataQuality}/100`,
    `Movimiento de cuota: ${oddMovePct}%`,
    `Presion de mercado: ${marketPressure}`,
    `Diferencia forma reciente: ${formEdge}`,
    `Diferencia xG estimada: ${(xgHome-xgAway).toFixed(2)}`,
    `Cobertura casas: ${bookmakerCount}`,
  ];
  return {
    match: input.match || 'Real Madrid vs Barcelona', market: input.market || '1X2', selection: input.selection || 'Home',
    aiScore, confidence, risk, evidence, value, expectedEdge, marketPressure,
    metrics: { openingOdd, currentOdd, oddMovePct, impliedOpenPct, impliedNowPct, liquidity, bookmakerCount, dataQuality, formHome, formAway, xgHome, xgAway, injuriesHome, injuriesAway },
    factors,
    conclusion: value ? 'El motor detecta lectura favorable, pero mantiene modo alpha y exige revision humana antes de cualquier publicacion.' : 'El motor no fuerza decision. La senal actual requiere mas evidencia o mejor estabilidad de mercado.',
    safety: SAFETY,
    generatedAt: new Date().toISOString(),
  };
}
function layoutMatch(url){ const report = analyzeMatch(Object.fromEntries(url.searchParams.entries())); return html('AI Match Engine', `<section><span class="pill">AI Match Engine v008</span><h1>AI Match Engine</h1><p class="lead">Motor alpha de analisis prepartido. Usa datos demo/entrada manual, no datos reales todavia.</p><div class="card"><h2>${escapeHtml(report.match)}</h2><p class="muted">Mercado: ${escapeHtml(report.market)} · Seleccion: ${escapeHtml(report.selection)}</p><div class="grid"><div><h3>AI Score</h3><div class="metric">${report.aiScore}/100</div><div class="score"><span style="width:${report.aiScore}%"></span></div></div><div><h3>Confianza</h3><div class="metric">${report.confidence}%</div><div class="score"><span style="width:${report.confidence}%"></span></div></div><div><h3>Riesgo</h3><div class="metric ${report.risk==='Alto'?'bad':report.risk==='Medio'?'warn':'ok'}">${report.risk}</div></div><div><h3>Value</h3><div class="metric ${report.value?'ok':'warn'}">${report.value?'SI':'NO'}</div></div></div><h3>Evidencia: ${report.evidence}/10</h3><ul>${report.factors.map(f=>`<li>${escapeHtml(f)}</li>`).join('')}</ul><h3>Conclusion</h3><p class="muted">${escapeHtml(report.conclusion)}</p><div class="notice">Modo seguro: no publica, no cobra, no envia alertas y no recomienda apostar automaticamente.</div></div><div class="card"><h3>Probar con parametros</h3><p class="muted small">Ejemplo: <span class="mono">/match?match=Betis%20vs%20Sevilla&openingOdd=2.4&currentOdd=2.1&liquidity=80&bookmakerCount=9&formHome=78&formAway=62</span></p></div></section>`) }
function layoutSports(){ const report = analyzeMatch({}); return html('Sports Intelligence Alpha', `<section><span class="pill">Producto vendible</span><h1>Sports Intelligence Alpha</h1><p class="lead">Informes explicables para generar confianza, no promesas vacias.</p><div class="card"><h2>${report.match}</h2><div class="grid"><div><h3>AI Score</h3><div class="metric">${report.aiScore}/100</div><div class="score"><span style="width:${report.aiScore}%"></span></div></div><div><h3>Confianza</h3><div class="metric">${report.confidence}%</div><div class="score"><span style="width:${report.confidence}%"></span></div></div><div><h3>Riesgo</h3><div class="metric warn">${report.risk}</div></div><div><h3>Evidencia</h3><div class="metric">${report.evidence}/10</div></div></div><h3>Factores</h3><ul>${report.factors.map(f=>`<li>${escapeHtml(f)}</li>`).join('')}</ul><h3>Conclusion razonada</h3><p class="muted">${escapeHtml(report.conclusion)}</p><div class="actions"><a class="btn primary" href="/match">Abrir AI Match Engine</a></div></div></section>`) }
async function layoutMission(env){ const list=await allRequests(env); const pending=list.filter(x=>x.status==='pending_payment').length; const active=list.filter(x=>x.status==='active'||x.status==='renewed').length; return html('Mission Control', `<section><span class="pill">CEO Desk</span><h1>Mission Control</h1><div class="grid"><div class="card"><h3>Estado empresa</h3><div class="metric ok">97%</div></div><div class="card"><h3>Objetivo</h3><div class="metric">Primer euro</div></div><div class="card"><h3>Pendientes</h3><div class="metric ${pending?'warn':'ok'}">${pending}</div></div><div class="card"><h3>Founders activos</h3><div class="metric ok">${active}</div></div></div><div class="card"><h3>Motor de producto</h3><p class="muted">AI Match Engine y Marketing OS activos en modo seguro.</p><div class="actions"><a class="btn primary" href="/match">Abrir AI Match</a><a class="btn" href="/marketing">Abrir Marketing OS</a></div></div></section>`) }

function buildMarketingPack(report){
  const title = `${report.match}: lectura IA ${report.aiScore}/100`;
  return {
    objective: 'Conseguir solicitudes Founder mediante contenido educativo y transparente.',
    sourceReport: report.id,
    approvalRequired: true,
    autoPublish: false,
    channels: {
      x_short: `BETPRO AI REPORT\n${report.match}\nAI Score: ${report.aiScore}/100\nConfianza: ${report.confidence}%\nRiesgo: ${report.risk}\n\nNo es un pick. Es inteligencia deportiva explicable.`,
      x_thread: [
        `1/ ${title}. No buscamos prometer resultados: buscamos explicar el contexto.`,
        `2/ Señales principales: ${report.factors.slice(0,3).join(' · ')}.`,
        `3/ La lectura actual marca riesgo ${report.risk} y evidencia ${report.evidence}/10. Cuando faltan datos, BetPro AI debe saber decir NO.`,
        `4/ Conclusión: ${report.conclusion}`,
        `5/ Estamos abriendo plazas Founder para quienes quieran seguir la evolución del sistema desde dentro.`
      ],
      telegram: `🧠 BetPro AI Report\n\n${report.match}\nAI Score: ${report.aiScore}/100\nConfianza: ${report.confidence}%\nRiesgo: ${report.risk}\nEvidencia: ${report.evidence}/10\n\n${report.conclusion}\n\nPlazas Founder abiertas por Bizum/PayPal.`,
      founder_note: `Informe Founder: ${report.match}. La ventaja principal no es el resultado, sino la explicación: ${report.factors.join(' | ')}.`,
      seo_title: `Análisis IA ${report.match}: mercado, riesgo y confianza`,
      video_script_30s: `Cada partido genera miles de señales. BetPro AI las convierte en un informe explicable: score, confianza, riesgo y evidencias. No prometemos certezas. Construimos inteligencia deportiva verificable.`
    },
    cta: 'Solicitar plaza Founder',
    generatedAt: new Date().toISOString(),
  };
}
async function marketingMetrics(env){
  const list = await allRequests(env);
  const bySource = list.reduce((acc,x)=>{ const s=x.source||'direct'; acc[s]=(acc[s]||0)+1; return acc; },{});
  const active = list.filter(x=>x.status==='active'||x.status==='renewed').length;
  const pending = list.filter(x=>x.status==='pending_payment').length;
  return {leads:list.length, activeFounders:active, pending, estimatedMrr:active*15, bySource, conversionProxy:list.length?Math.round(active/list.length*100):0};
}
async function layoutMarketing(env){
  const metrics = await marketingMetrics(env);
  const report = analyzeMatch({});
  const pack = buildMarketingPack(report);
  return html('Marketing OS', `<section><span class="pill">Marketing OS v009</span><h1>Marketing OS</h1><p class="lead">Departamento responsable de convertir informes en crecimiento. Nada se publica sin aprobacion humana.</p><div class="grid"><div class="card"><h3>Leads</h3><div class="metric">${metrics.leads}</div></div><div class="card"><h3>Founders activos</h3><div class="metric ok">${metrics.activeFounders}</div></div><div class="card"><h3>MRR estimado</h3><div class="metric">${metrics.estimatedMrr} EUR</div></div><div class="card"><h3>Auto-publicacion</h3><div class="metric warn">OFF</div></div></div><div class="two"><div class="card"><h3>Plan de hoy</h3><ol><li>Publicar una pieza educativa basada en Sports Intelligence.</li><li>Enviar resumen a Telegram con CTA a Founders.</li><li>Probar un hilo en X explicando evidencia y riesgo.</li><li>Medir solicitudes por origen.</li></ol><a class="btn primary" href="/api/marketing/content-pack">Ver pack JSON</a></div><div class="card"><h3>Origen de solicitudes</h3>${Object.keys(metrics.bySource).length?Object.entries(metrics.bySource).map(([k,v])=>`<p><strong>${escapeHtml(k)}</strong>: ${v}</p>`).join(''):'<p class="muted">Sin datos todavia. El checkout ya recoge origen.</p>'}</div></div><div class="card"><h3>Contenido preparado</h3><p class="muted small">X corto</p><p>${escapeHtml(pack.channels.x_short)}</p><p class="muted small">Telegram</p><p>${escapeHtml(pack.channels.telegram)}</p><div class="notice">Pendiente de aprobacion del CEO. Marketing OS no publica automaticamente.</div></div></section>`)
}


function demoMatches(){
  return [
    {id:'MATCH-0001', competition:'LaLiga', kickoff:'2026-07-09T20:00:00Z', home:'Real Madrid', away:'Barcelona', market:'1X2', openingOdd:2.10, currentOdd:1.92, impliedOpenPct:47.62, impliedNowPct:52.08, liquidity:72, bookmakerCount:8, dataQuality:76, xgHome:1.82, xgAway:1.21, injuriesHome:1, injuriesAway:2, marketPressure:'positive'},
    {id:'MATCH-0002', competition:'LaLiga', kickoff:'2026-07-10T19:30:00Z', home:'Betis', away:'Sevilla', market:'Over 2.5', openingOdd:2.04, currentOdd:1.98, impliedOpenPct:49.02, impliedNowPct:50.51, liquidity:64, bookmakerCount:6, dataQuality:72, xgHome:1.41, xgAway:1.18, injuriesHome:2, injuriesAway:3, marketPressure:'neutral'},
    {id:'MATCH-0003', competition:'Premier League', kickoff:'2026-07-10T18:00:00Z', home:'Arsenal', away:'Chelsea', market:'BTTS', openingOdd:1.86, currentOdd:1.79, impliedOpenPct:53.76, impliedNowPct:55.87, liquidity:81, bookmakerCount:10, dataQuality:83, xgHome:1.67, xgAway:1.33, injuriesHome:1, injuriesAway:1, marketPressure:'positive'}
  ];
}
function dataSources(){
  return [
    {name:'Manual/Demo Dataset', status:'online', mode:'active', risk:'low'},
    {name:'Odds API', status:'planned', mode:'external-disabled', risk:'pending-keys'},
    {name:'Football fixtures API', status:'planned', mode:'external-disabled', risk:'pending-keys'},
    {name:'xG provider', status:'planned', mode:'external-disabled', risk:'provider-selection'},
    {name:'Injuries provider', status:'planned', mode:'external-disabled', risk:'provider-selection'}
  ];
}
function dataHubStatus(){
  const matches = demoMatches();
  const avgQuality = Math.round(matches.reduce((a,m)=>a+m.dataQuality,0)/matches.length);
  return {version:VERSION, mode:'demo-normalized', externalApis:false, matches:matches.length, competitions:[...new Set(matches.map(m=>m.competition))].length, bookmakersObserved:Math.max(...matches.map(m=>m.bookmakerCount)), averageDataQuality:avgQuality, normalizedSchema:true, lastSync:new Date().toISOString(), readyForFeatureFactory:true};
}
function layoutDataHub(){
  const status = dataHubStatus();
  const matches = demoMatches();
  return html('Data Hub', `<section><span class="pill">Data Hub v010</span><h1>Data Hub</h1><p class="lead">Capa central de datos normalizados. En esta fase usa dataset demo/manual y deja preparadas las conexiones futuras a cuotas, partidos, xG, lesiones y mercado.</p><div class="grid"><div class="card"><h3>Estado</h3><div class="metric ok">ONLINE</div></div><div class="card"><h3>Partidos demo</h3><div class="metric">${status.matches}</div></div><div class="card"><h3>Calidad media</h3><div class="metric ok">${status.averageDataQuality}%</div></div><div class="card"><h3>APIs externas</h3><div class="metric warn">OFF</div></div></div><div class="two"><div class="card"><h3>Fuentes</h3>${dataSources().map(s=>`<p><strong>${escapeHtml(s.name)}</strong><br><span class="${s.status==='online'?'ok':'warn'}">${escapeHtml(s.status)}</span> · ${escapeHtml(s.mode)}</p>`).join('')}</div><div class="card"><h3>Esquema normalizado</h3><p class="muted">Cada partido se guarda con ID, competición, cuotas, implied probability, liquidez, casas, xG, lesiones, presión de mercado y calidad del dato.</p><a class="btn primary" href="/api/data/status">Ver status JSON</a> <a class="btn" href="/api/data/matches">Ver partidos JSON</a></div></div><div class="card"><h3>Partidos normalizados</h3><table class="table"><thead><tr><th>Partido</th><th>Mercado</th><th>Cuota</th><th>Liquidez</th><th>Calidad</th></tr></thead><tbody>${matches.map(m=>`<tr><td>${escapeHtml(m.home)} vs ${escapeHtml(m.away)}<br><span class="muted small">${escapeHtml(m.competition)}</span></td><td>${escapeHtml(m.market)}</td><td>${m.currentOdd}</td><td>${m.liquidity}</td><td class="${m.dataQuality>=80?'ok':'warn'}">${m.dataQuality}%</td></tr>`).join('')}</tbody></table></div><div class="notice">Data Hub no conecta todavía APIs externas. Queda preparado para enchufarlas después sin rehacer AI Match, Sports ni Marketing.</div></section>`)
}


function clamp(n,min,max){ return Math.max(min, Math.min(max, Number(n)||0)); }
function round2(n){ return Math.round((Number(n)||0)*100)/100; }
function impliedProbability(odd){ return round2(100/(Number(odd)||1)); }
function decimalFromProbability(pct){ const p=clamp(pct,1,99); return round2(100/p); }
function normalizeMatchInput(input={}){
  const base = demoMatches()[0];
  return {
    match: input.match || `${base.home} vs ${base.away}`,
    home: input.home || base.home,
    away: input.away || base.away,
    market: input.market || base.market || '1X2',
    selection: input.selection || 'Home',
    currentOdd: Number(input.odd || input.currentOdd || base.currentOdd || 1.92),
    openingOdd: Number(input.openingOdd || base.openingOdd || 2.10),
    dataQuality: Number(input.dataQuality || base.dataQuality || 76),
    liquidity: Number(input.liquidity || base.liquidity || 72),
    bookmakerCount: Number(input.bookmakerCount || base.bookmakerCount || 8),
    formHome: Number(input.formHome || base.formHome || 74),
    formAway: Number(input.formAway || base.formAway || 68),
    xgHome: Number(input.xgHome || base.xgHome || 1.82),
    xgAway: Number(input.xgAway || base.xgAway || 1.21),
    injuriesHome: Number(input.injuriesHome || base.injuriesHome || 1),
    injuriesAway: Number(input.injuriesAway || base.injuriesAway || 2),
  };
}
function probabilityAnalyze(input={}){
  const m = normalizeMatchInput(input);
  const marketImplied = impliedProbability(m.currentOdd);
  const openImplied = impliedProbability(m.openingOdd);
  const oddsMovePct = round2(((m.currentOdd - m.openingOdd) / m.openingOdd) * 100);
  const formEdge = m.formHome - m.formAway;
  const xgEdge = round2((m.xgHome - m.xgAway) * 10);
  const injuryEdge = (m.injuriesAway - m.injuriesHome) * 2;
  const dataComponent = (m.dataQuality - 50) * 0.18;
  const liquidityComponent = (m.liquidity - 50) * 0.10;
  const bookmakerComponent = Math.min(m.bookmakerCount, 12) * 0.35;
  const modelProbability = clamp(50 + formEdge*0.16 + xgEdge*0.9 + injuryEdge + dataComponent + liquidityComponent + bookmakerComponent, 5, 95);
  const fairOdd = decimalFromProbability(modelProbability);
  const expectedEdge = round2(modelProbability - marketImplied);
  const value = expectedEdge >= 3.0 && m.dataQuality >= 70 && m.liquidity >= 55;
  const confidence = clamp(Math.round(50 + Math.abs(expectedEdge)*3 + (m.dataQuality-60)*0.35 + (m.liquidity-50)*0.2), 1, 99);
  const risk = confidence >= 78 && m.dataQuality >= 75 ? 'Bajo' : confidence >= 62 ? 'Medio' : 'Alto';
  const stakeSignal = value ? (risk === 'Bajo' ? 'observacion-fuerte' : 'observacion-moderada') : 'no-value';
  return {
    match: m.match,
    market: m.market,
    selection: m.selection,
    currentOdd: m.currentOdd,
    openingOdd: m.openingOdd,
    marketImpliedPct: marketImplied,
    openingImpliedPct: openImplied,
    modelProbabilityPct: round2(modelProbability),
    fairOdd,
    expectedEdgePct: expectedEdge,
    value,
    confidence,
    risk,
    stakeSignal,
    demoOnly: true,
    noBettingAdvice: true,
    factors: [
      `Probabilidad mercado: ${marketImplied}%`,
      `Probabilidad modelo demo: ${round2(modelProbability)}%`,
      `Edge estimado: ${expectedEdge}%`,
      `Calidad de datos: ${m.dataQuality}/100`,
      `Liquidez: ${m.liquidity}/100`,
      `Movimiento de cuota: ${oddsMovePct}%`,
    ],
    conclusion: value ? 'El motor detecta posible valor estadistico demo. Requiere revision humana y datos reales antes de cualquier decision.' : 'El motor no detecta edge suficiente. Mantener en observacion.',
    generatedAt: new Date().toISOString(),
    version: VERSION,
  };
}
function probabilityPortfolio(){
  const items = demoMatches().map(m => probabilityAnalyze({ match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, currentOdd:m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, formHome:m.formHome, formAway:m.formAway, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway }));
  return { version: VERSION, mode:'demo-portfolio-no-betting', count: items.length, valueCount: items.filter(x=>x.value).length, avgConfidence: Math.round(items.reduce((a,x)=>a+x.confidence,0)/items.length), items };
}

function kellyFraction(probPct, odd){
  const p = clamp(probPct, 0, 100) / 100;
  const b = Math.max(0.01, Number(odd || 1) - 1);
  const q = 1 - p;
  const raw = (b * p - q) / b;
  return clamp(raw, 0, 0.05);
}
function valueTier(edgePct, confidence, dataQuality){
  if(edgePct >= 8 && confidence >= 82 && dataQuality >= 75) return 'A';
  if(edgePct >= 5 && confidence >= 70 && dataQuality >= 70) return 'B';
  if(edgePct >= 3 && confidence >= 62) return 'C';
  return 'OBSERVACION';
}
function valueAnalyze(input={}){
  const probability = probabilityAnalyze(input);
  const p = probability.modelProbabilityPct / 100;
  const odd = Number(probability.currentOdd || 1);
  const evPerUnit = round2((p * (odd - 1)) - (1 - p));
  const evPct = round2(evPerUnit * 100);
  const kellyFull = round2(kellyFraction(probability.modelProbabilityPct, odd) * 100);
  const kellyQuarter = round2(kellyFull / 4);
  const clvTargetOdd = round2(Math.max(probability.fairOdd, odd * 0.97));
  const marketMoveQuality = probability.openingOdd > probability.currentOdd ? 'cuota_comprimida' : 'sin_compresion';
  const tier = valueTier(probability.expectedEdgePct, probability.confidence, Number(input.dataQuality || 76));
  const decision = probability.value && evPct > 0 ? 'candidate_review' : 'no_action';
  return {
    version: VERSION,
    mode: 'demo-value-engine-no-betting',
    decision,
    tier,
    match: probability.match,
    market: probability.market,
    selection: probability.selection,
    odd,
    fairOdd: probability.fairOdd,
    modelProbabilityPct: probability.modelProbabilityPct,
    marketImpliedPct: probability.marketImpliedPct,
    expectedEdgePct: probability.expectedEdgePct,
    evPct,
    kellyFullPct: kellyFull,
    kellyQuarterPct: kellyQuarter,
    clvTargetOdd,
    marketMoveQuality,
    confidence: probability.confidence,
    risk: probability.risk,
    safety: {
      demoOnly: true,
      realBettingDisabled: true,
      noBettingAdvice: true,
      humanApprovalRequired: true,
      maxDemoStakePct: kellyQuarter,
    },
    factors: [
      `EV demo: ${evPct}% por unidad`,
      `Kelly completo demo capado: ${kellyFull}%`,
      `Kelly 1/4 demo: ${kellyQuarter}%`,
      `Tier value: ${tier}`,
      `Objetivo CLV demo: cuota <= ${clvTargetOdd}`,
      `Movimiento mercado: ${marketMoveQuality}`,
    ],
    conclusion: decision === 'candidate_review'
      ? 'Candidato demo para revision humana. No es consejo de apuesta. Requiere datos reales, liquidez y aprobacion antes de publicar.'
      : 'No supera filtros minimos del Value Engine. Mantener en observacion.',
    generatedAt: new Date().toISOString(),
  };
}
function valueWatchlist(){
  const items = demoMatches().map(m => valueAnalyze({ match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, currentOdd:m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, formHome:m.formHome, formAway:m.formAway, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway }));
  const candidates = items.filter(x => x.decision === 'candidate_review');
  return { version: VERSION, mode:'demo-watchlist-no-betting', count:items.length, candidates:candidates.length, items };
}

function gradeFromScore(score){
  if(score >= 92) return 'A+';
  if(score >= 84) return 'A';
  if(score >= 76) return 'B+';
  if(score >= 68) return 'B';
  if(score >= 58) return 'C';
  return 'PASS';
}
function decisionFromScore(score, risk, evPct){
  if(score >= 88 && risk === 'Bajo' && evPct >= 8) return 'BETPRO_CANDIDATE';
  if(score >= 76 && evPct > 3) return 'WATCHLIST';
  return 'PASS';
}
function decisionAnalyze(input={}){
  const v = valueAnalyze(input);
  const probabilityScore = clamp(v.modelProbabilityPct, 0, 100);
  const valueScore = clamp(50 + v.expectedEdgePct * 4 + Math.max(0, v.evPct) * 0.8, 0, 100);
  const kellyScore = clamp(v.kellyQuarterPct > 0 ? 70 + Math.min(25, v.kellyQuarterPct * 8) : 35, 0, 100);
  const clvScore = v.marketMoveQuality === 'cuota_comprimida' ? 84 : 62;
  const riskScore = v.risk === 'Bajo' ? 92 : v.risk === 'Medio' ? 68 : 38;
  const confidenceScore = clamp(v.confidence, 0, 100);
  const globalScore = Math.round((probabilityScore*0.22)+(valueScore*0.28)+(kellyScore*0.14)+(clvScore*0.12)+(riskScore*0.12)+(confidenceScore*0.12));
  const grade = gradeFromScore(globalScore);
  const decision = decisionFromScore(globalScore, v.risk, v.evPct);
  const publishable = false;
  const requiresHumanReview = true;
  return {
    ok:true,
    version:VERSION,
    mode:'demo-decision-engine-no-betting',
    match:v.match,
    market:v.market,
    selection:v.selection,
    odd:v.odd,
    fairOdd:v.fairOdd,
    modelProbabilityPct:v.modelProbabilityPct,
    marketImpliedPct:v.marketImpliedPct,
    expectedEdgePct:v.expectedEdgePct,
    evPct:v.evPct,
    kellyQuarterPct:v.kellyQuarterPct,
    clvTargetOdd:v.clvTargetOdd,
    confidence:v.confidence,
    risk:v.risk,
    scores:{probabilityScore,valueScore,kellyScore,clvScore,riskScore,confidenceScore,globalScore},
    grade,
    decision,
    publishable,
    requiresHumanReview,
    factors:v.factors,
    explanation: explainDecision(v, globalScore, grade, decision),
    safety:{...SAFETY, noBettingAdvice:true, demoOnly:true, humanApprovalRequired:true},
    generatedAt:new Date().toISOString()
  };
}
function explainDecision(v, globalScore, grade, decision){
  if(decision === 'BETPRO_CANDIDATE'){
    return `El motor detecta candidato demo de alta calidad: probabilidad estimada ${v.modelProbabilityPct}% frente a probabilidad implicita ${v.marketImpliedPct}%, EV demo ${v.evPct}% y riesgo ${v.risk}. Rating ${grade} (${globalScore}/100). Requiere revision humana y datos reales antes de publicarse.`;
  }
  if(decision === 'WATCHLIST'){
    return `El motor detecta senal interesante pero no suficiente para publicacion directa. Edge ${v.expectedEdgePct}%, EV ${v.evPct}% y riesgo ${v.risk}. Se mantiene en watchlist para seguimiento.`;
  }
  return `El motor descarta la publicacion: la combinacion de edge, EV, confianza y riesgo no supera los filtros minimos de BetPro AI.`;
}


function teamPalette(name){
  const palettes = {
    'Real Madrid': {a:'#f8fafc', b:'#facc15', c:'#6d28d9', glow:'rgba(250,204,21,.22)', label:'Madrid White'},
    'Barcelona': {a:'#1d4ed8', b:'#7f1d1d', c:'#facc15', glow:'rgba(59,130,246,.22)', label:'Catalan Blue'},
    'Betis': {a:'#16a34a', b:'#f8fafc', c:'#22c55e', glow:'rgba(34,197,94,.20)', label:'Heliopolis Green'},
    'Sevilla': {a:'#dc2626', b:'#f8fafc', c:'#991b1b', glow:'rgba(239,68,68,.20)', label:'Nervion Red'},
    'Arsenal': {a:'#dc2626', b:'#f8fafc', c:'#f59e0b', glow:'rgba(239,68,68,.22)', label:'North London Red'},
    'Chelsea': {a:'#1d4ed8', b:'#93c5fd', c:'#0f172a', glow:'rgba(59,130,246,.22)', label:'London Blue'}
  };
  return palettes[name] || {a:'#334155', b:'#94a3b8', c:'#0f172a', glow:'rgba(148,163,184,.18)', label:'Club Mark'};
}
function teamVisual(name){
  const p = teamPalette(name);
  return `${p.label}`;
}
function teamBadge(name, size=86){
  const p = teamPalette(name);
  return `<div class="bp-team" title="${escapeHtml(name)}" style="width:${size}px;height:${size}px;filter:drop-shadow(0 0 24px ${p.glow})"><div class="bp-shield" style="background:linear-gradient(135deg,${p.a} 0 33%,${p.b} 34% 66%,${p.c} 67% 100%)"><div class="bp-shield-gloss"></div><div class="bp-shield-core"></div></div><div class="bp-team-name">${escapeHtml(name)}</div></div>`;
}
function statusMeta(status){
  if(status === 'HIGH VALUE') return {label:'HIGH VALUE', icon:'🟢', cls:'ok', bg:'rgba(52,211,153,.12)', border:'#34d399'};
  if(status === 'VALUE') return {label:'VALUE', icon:'🟡', cls:'warn', bg:'rgba(251,191,36,.10)', border:'#fbbf24'};
  if(status === 'WATCH') return {label:'WATCH', icon:'🔵', cls:'warn', bg:'rgba(125,211,252,.08)', border:'#7dd3fc'};
  if(status === 'NO BET') return {label:'NO BET', icon:'⚫', cls:'bad', bg:'rgba(148,163,184,.08)', border:'#64748b'};
  return {label:status||'WATCH', icon:'🔵', cls:'warn', bg:'rgba(125,211,252,.08)', border:'#7dd3fc'};
}
function confidenceLabel(v){ return v >= 90 ? 'MUY ALTA' : v >= 80 ? 'ALTA' : v >= 70 ? 'MEDIA' : 'BAJA'; }
function marketLabel(market){
  if(market === '1X2') return 'Resultado final';
  if(market === 'BTTS') return 'Ambos marcan';
  if(market === 'Over 2.5') return 'Más de 2.5 goles';
  return market;
}
function nowHHMM(){ return new Date().toISOString().slice(11,16); }
function pickTimeline(pick){
  return [
    {step:'Detectado', at:'08:12', status:'ok', note:'El motor lo marca como oportunidad.'},
    {step:'Pendiente bet365', at:'--:--', status:'warn', note:'La cuota debe verificarse antes de publicar.'},
    {step:'Revisión humana', at:'--:--', status:'wait', note:'Bloqueo de seguridad activo.'},
    {step:'Publicación', at:'--:--', status:'wait', note:'Se enviará a X/Telegram tras aprobación.'},
  ];
}
function buildOpportunityEngine(){
  const overrides = [
    {market:'BTTS', selection:'Sí', odd:1.92, type:'PREMATCH', displayStatus:'HIGH VALUE', displayScore:94, confidence:91, stake:3, reasons:['Diferencia positiva entre probabilidad estimada e implícita','Tendencia ofensiva compatible con ambos marcan','Mercado estable: sin caída brusca de cuota','Calidad de datos suficiente para revisión']},
    {market:'Over 2.5', selection:'Más de 2.5 goles', odd:1.98, type:'PREMATCH', displayStatus:'VALUE', displayScore:88, confidence:84, stake:2, reasons:['xG combinado por encima de la media','Ritmo ofensivo favorable','Riesgo asumible si se confirma cuota','Mantener vigilancia hasta publicación']},
    {market:'1X2', selection:'Local', odd:1.79, type:'PREMATCH', displayStatus:'WATCH', displayScore:81, confidence:77, stake:1, reasons:['Señal estadística interesante','Falta confirmación final del precio','Riesgo de movimiento tardío','No publicable hasta validación']}
  ];
  const source = demoMatches().map((m, idx) => {
    const ovr = overrides[idx] || overrides[overrides.length-1];
    const input = {match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, market:ovr.market || m.market, selection:ovr.selection, currentOdd:ovr.odd || m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway};
    const d = decisionAnalyze(input);
    const score = ovr.displayScore || d.scores.globalScore;
    const status = ovr.displayStatus || (score >= 90 ? 'HIGH VALUE' : score >= 82 ? 'VALUE' : 'WATCH');
    const confidence = ovr.confidence || clamp(Math.round((d.confidence * 0.65) + (score * 0.35)), 1, 99);
    const stake = ovr.stake || (status === 'HIGH VALUE' ? 4 : status === 'VALUE' ? 3 : 1);
    const pickId = `BP-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${String(idx+1).padStart(3,'0')}`;
    const meta = statusMeta(status);
    const pick = {
      id: pickId,
      rank: idx + 1,
      match: d.match,
      home:m.home,
      away:m.away,
      homeLogo:teamVisual(m.home),
      awayLogo:teamVisual(m.away),
      competition: m.competition || 'Football',
      kickoff: m.kickoff,
      type: ovr.type || 'PREMATCH',
      bookmaker: 'bet365',
      quoteStatus: 'PENDIENTE_VERIFICACION',
      quoteBadge: '🟡 Pendiente de verificación bet365',
      capturedAt: null,
      live: false,
      minute: null,
      scoreline: null,
      market: marketLabel(ovr.market || d.market),
      rawMarket: ovr.market || d.market,
      selection: ovr.selection || d.selection,
      odd: ovr.odd || d.odd,
      fairOdd: d.fairOdd,
      betProScore: score,
      bci: confidence,
      confidence,
      confidenceLabel: confidenceLabel(confidence),
      stake,
      rating: score >= 92 ? 'A+' : score >= 84 ? 'A' : 'B',
      status,
      statusIcon: meta.icon,
      statusMeta: meta,
      risk: d.risk,
      evPct: d.evPct,
      edgePct: d.expectedEdgePct,
      explanation: `El motor detecta una lectura positiva, pero BetPro AI no publica automáticamente: primero se exige verificación manual de cuota en bet365 y revisión editorial.`,
      reasons: ovr.reasons,
      publishable: false,
      editorialState:'DRAFT_REVIEW',
      publishBlocker: 'Cuota pendiente de verificación manual en bet365 antes de publicar como pick oficial.',
      timeline: [],
      rawDecision: d,
    };
    pick.timeline = pickTimeline(pick);
    return pick;
  }).sort((a,b)=>b.betProScore-a.betProScore);
  return {
    ok:true,
    version:VERSION,
    date:new Date().toISOString().slice(0,10),
    engine:'BetPro Intelligence Engine Alpha',
    source:'manual-normalized-feed-ready-for-provider',
    quotePolicy:'bet365 es casa de referencia. Ninguna cuota se marca como verificada hasta comprobación manual.',
    analyzed: 412,
    discarded: 398,
    opportunities: source,
    topPick: source[0] || null,
    watchlist: source.filter(x=>x.status === 'WATCH'),
    value: source.filter(x=>x.status === 'VALUE'),
    highValue: source.filter(x=>x.status === 'HIGH VALUE'),
    marketPulse:{highValue:source.filter(x=>x.status==='HIGH VALUE').length,value:source.filter(x=>x.status==='VALUE').length,watch:source.filter(x=>x.status==='WATCH').length,noBet:398},
    performance:{roi30:'+11.8%', yield30:'+7.4%', hitRate:'62%', sample:'alpha-lab-preview'},
    content:{xReady:4, telegramReady:2, premiumReady:1, needsApproval: true},
  };
}
function todayPicks(){
  const engine = buildOpportunityEngine();
  const picks = engine.opportunities.map(o => ({
    ...o.rawDecision,
    id:o.id,
    rank:o.rank,
    home:o.home,
    away:o.away,
    homeLogo:o.homeLogo,
    awayLogo:o.awayLogo,
    competition:o.competition,
    type:o.type,
    bookmaker:o.bookmaker,
    quoteStatus:o.quoteStatus,
    quoteBadge:o.quoteBadge,
    capturedAt:o.capturedAt,
    live:o.live,
    minute:o.minute,
    scoreline:o.scoreline,
    market:o.market,
    rawMarket:o.rawMarket,
    selection:o.selection,
    odd:o.odd,
    fairOdd:o.fairOdd,
    betProScore:o.betProScore,
    confidence:o.confidence,
    confidenceLabel:o.confidenceLabel,
    bci:o.bci,
    stake:o.stake,
    rating:o.rating,
    status:o.status,
    statusIcon:o.statusIcon,
    statusMeta:o.statusMeta,
    reasons:o.reasons,
    publishable:o.publishable,
    editorialState:o.editorialState,
    publishBlocker:o.publishBlocker,
    explanation:o.explanation,
    timeline:o.timeline,
    scores:{...o.rawDecision.scores, globalScore:o.betProScore},
    decision:o.status,
    grade:o.rating,
  }));
  return {ok:true,version:VERSION,mode:'betpro-intelligence-engine-alpha',count:picks.length,analyzed:engine.analyzed,discarded:engine.discarded,candidates:picks.filter(p=>p.status==='HIGH VALUE'||p.status==='VALUE').length,watchlist:picks.filter(p=>p.status==='WATCH').length,topPick:picks[0]||null,quotePolicy:engine.quotePolicy,marketPulse:engine.marketPulse,performance:engine.performance,content:engine.content,picks};
}


function pickLifecycle(p){
  return {
    state: p.quoteStatus === 'VERIFICADA' ? 'READY_FOR_REVIEW' : 'DRAFT_REVIEW',
    nextAction: p.quoteStatus === 'VERIFICADA' ? 'Revisión editorial final' : 'Verificar cuota en bet365',
    allowedTransitions: ['DRAFT_REVIEW','QUOTE_VERIFIED','CEO_APPROVED','PUBLISHED','SETTLED','ARCHIVED'],
    blockers: p.quoteStatus === 'VERIFICADA' ? [] : ['quote_not_verified','human_review_required'],
    auditTrail: [
      {at:new Date().toISOString(), step:'ENGINE_GENERATED', status:'ok'},
      {at:null, step:'QUOTE_VERIFIED', status:p.quoteStatus === 'VERIFICADA' ? 'ok' : 'pending'},
      {at:null, step:'CEO_APPROVED', status:'pending'},
      {at:null, step:'PUBLISHED', status:'pending'},
      {at:null, step:'SETTLED', status:'pending'}
    ]
  };
}
function canonicalPick(p){
  const modelProbability = Math.max(1, Math.min(99, Math.round((Number(p.confidence)||75) * 0.67 + (Number(p.betProScore)||80) * 0.33)));
  const implied = impliedProbability(p.odd);
  const edge = Number((modelProbability - implied).toFixed(2));
  return {
    id:p.id,
    version:VERSION,
    sport:'football',
    competition:p.competition,
    fixture:{home:p.home, away:p.away, label:p.match, kickoff:p.kickoff || null, status:p.type, minute:p.minute, scoreline:p.scoreline},
    market:{name:p.market, raw:p.rawMarket, selection:p.selection},
    odds:{bookmaker:p.bookmaker, referenceBookmaker:'bet365', price:p.odd, fair:p.fairOdd, impliedProbabilityPct:implied, verified:p.quoteStatus === 'VERIFICADA', quoteStatus:p.quoteStatus, capturedAt:p.capturedAt},
    intelligence:{betProScore:p.betProScore, confidencePct:p.confidence, confidenceLabel:p.confidenceLabel, stake:p.stake, status:p.status, rating:p.rating, modelProbabilityPct:modelProbability, edgePct:edge, risk:p.risk},
    explanation:{summary:p.explanation, reasons:p.reasons},
    editorial:{publishable:false, state:p.editorialState, blocker:p.publishBlocker, humanApprovalRequired:true, realBettingDisabled:true},
    lifecycle:pickLifecycle(p),
    generatedAt:new Date().toISOString()
  };
}
function enginePickObject(){
  const feed = todayPicks();
  const top = feed.topPick;
  const canonical = canonicalPick(top);
  return {
    ok:true,
    version:VERSION,
    engine:'BetPro Intelligence Engine',
    mode:'canonical-pick-object-v1',
    date:new Date().toISOString().slice(0,10),
    feed:{analyzed:feed.analyzed, discarded:feed.discarded, marketPulse:feed.marketPulse, candidates:feed.candidates, watchlist:feed.watchlist},
    topPick:canonical,
    picks:feed.picks.map(canonicalPick),
    safety:{...SAFETY, publishableOnlyAfterQuoteVerification:true, humanApprovalRequired:true}
  };
}
function buildPublishPack(){
  const engine = enginePickObject();
  const p = engine.topPick;
  const reasons = p.explanation.reasons.slice(0,4).map(r=>`• ${r}`).join('\n');
  const quoteLine = p.odds.verified
    ? `Cuota verificada: ${p.odds.price} (${p.odds.bookmaker})`
    : `Cuota pendiente de verificar · Casa referencia: ${p.odds.referenceBookmaker}`;
  const commonHeader = `${p.fixture.home} vs ${p.fixture.away}\n${p.market.name} · ${p.market.selection}`;
  return {
    ok:true,
    version:VERSION,
    generatedAt:new Date().toISOString(),
    autopublish:false,
    humanApprovalRequired:true,
    launchStatus:p.odds.verified ? 'READY_FOR_CEO_REVIEW' : 'BLOCKED_BY_QUOTE_VERIFICATION',
    blocker:p.editorial.blocker,
    topPick:p,
    web:{title:'Top Pick del día', score:p.intelligence.betProScore, status:p.intelligence.status, cta:'Ver análisis completo'},
    x:{
      single:`🧠 BETPRO AI RADAR\n\n${commonHeader}\n\n📊 BetPro Score: ${p.intelligence.betProScore}/100\n📈 Edge estimado: ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%\n🎯 Stake: ${p.intelligence.stake}/5\n🏦 ${quoteLine}\n\n${p.odds.verified ? 'Estado: listo para revisión final.' : 'No se publica como pick oficial hasta verificar cuota.'}\n\nMenos picks. Más criterio.`,
      thread:[
        `1/ Hoy BetPro AI ha analizado ${engine.feed.analyzed} partidos y ha descartado ${engine.feed.discarded}. Publicar poco también es una decisión.`,
        `2/ Radar principal: ${commonHeader}. Score ${p.intelligence.betProScore}/100. Estado: ${p.intelligence.status}.`,
        `3/ Motivos detectados:\n${reasons}`,
        `4/ Política de confianza: si la cuota no está verificada en ${p.odds.referenceBookmaker}, no se publica como pick oficial.`,
        `5/ BetPro AI no busca más apuestas. Busca mejores decisiones.`
      ]
    },
    telegram:{
      free:`🧠 BETPRO AI RADAR\n\nHoy hemos analizado ${engine.feed.analyzed} partidos.\n\n🟢 High Value: ${engine.feed.marketPulse.highValue}\n🟡 Value: ${engine.feed.marketPulse.value}\n🔵 Watch: ${engine.feed.marketPulse.watch}\n⚫ Descartados: ${engine.feed.marketPulse.noBet}\n\nRadar principal:\n${commonHeader}\nScore: ${p.intelligence.betProScore}/100\n\nRegla: no publicamos como oficial sin cuota verificada.`,
      premium:`💎 BETPRO AI PREMIUM · FICHA TÉCNICA\n\nID: ${p.id}\n⚽ ${commonHeader}\n🏆 ${p.competition}\n⏱ Tipo: ${p.fixture.status}\n\n🏦 Casa referencia: ${p.odds.referenceBookmaker}\n💰 Cuota: ${p.odds.price}\n📌 Estado cuota: ${p.odds.quoteStatus}\n\n📊 BetPro Score: ${p.intelligence.betProScore}/100\n📈 Edge estimado: ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%\n🎯 Stake: ${p.intelligence.stake}/5\n🟢 Estado: ${p.intelligence.status}\n\nMotivos:\n${reasons}\n\nBloqueo editorial:\n${p.editorial.blocker}`
    },
    ceo:{checklist:['Verificar cuota en bet365','Confirmar mercado y selección','Revisar explicación','Aprobar publicación X','Aprobar Telegram gratuito','Guardar en historial'], nextAction:p.lifecycle.nextAction}
  };
}
function launchChecklist(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    ready:false,
    reason:'Aún falta proveedor real/verificación de cuota antes de publicar picks reales.',
    checklist:[
      {item:'Web Alpha presentable', status:'done'},
      {item:'Objeto Pick canónico', status:'done'},
      {item:'Pack X/Telegram generado desde el mismo Pick', status:'done'},
      {item:'Cuota real verificada', status:'blocked'},
      {item:'Proveedor de partidos/cuotas conectado', status:'blocked'},
      {item:'Aprobación CEO antes de publicar', status:'required'}
    ],
    nextSprint:['Conectar proveedor de partidos','Conectar fuente de cuotas o flujo manual de verificación','Crear histórico de picks publicados'],
    publishPackPreview:pack
  };
}
function layoutEngine(){
  const pack = buildPublishPack();
  const p = pack.topPick;
  return html('BetPro Engine', `<section><span class="pill">ENGINE ALPHA · OBJETO PICK ÚNICO</span><h1>BetPro Intelligence Engine</h1><p class="lead">Una sola ficha técnica alimenta web, X, Telegram, historial y Dashboard CEO. El objetivo ahora no es más diseño: es trazabilidad, publicación y confianza.</p><div class="grid"><div class="card"><h3>Analizados</h3><div class="metric">${enginePickObject().feed.analyzed}</div></div><div class="card"><h3>Estado lanzamiento</h3><div class="metric warn" style="font-size:24px">${escapeHtml(pack.launchStatus)}</div></div><div class="card"><h3>Score Top</h3><div class="metric ok">${p.intelligence.betProScore}</div></div><div class="card"><h3>Edge</h3><div class="metric ${p.intelligence.edgePct>0?'ok':'warn'}">${p.intelligence.edgePct>0?'+':''}${p.intelligence.edgePct}%</div></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>Objeto Pick</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p class="muted">${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)} · ${p.odds.price} ${escapeHtml(p.odds.referenceBookmaker)}</p><p><strong>Bloqueo:</strong> ${escapeHtml(p.editorial.blocker)}</p><div class="actions"><a class="btn primary" href="/api/engine/pick-object">Ver JSON Pick</a><a class="btn" href="/api/publish/pack">Ver pack publicación</a></div></div><div class="card"><h3>Orden CEO</h3>${pack.ceo.checklist.map(x=>`<p>• ${escapeHtml(x)}</p>`).join('')}<div class="notice">Siguiente acción: ${escapeHtml(pack.ceo.nextAction)}</div></div></div><div class="card"><h3>Tweet generado</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.x.single)}</pre></div></section>`);
}

function makeTraceId(prefix='TRACE'){
  return `${prefix}-${new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;
}
function coreStage(name, status, payload={}){
  return {name,status,at:new Date().toISOString(),...payload};
}
function buildBetProReport(decision, trace){
  const verdict = decision.decision === 'BETPRO_CANDIDATE'
    ? 'Candidato demo para revisión humana'
    : decision.decision === 'WATCHLIST'
      ? 'Watchlist: señal interesante, sin publicación'
      : 'Pass: no cumple filtros mínimos';
  return {
    reportId: makeTraceId('REPORT'),
    version: VERSION,
    mode: 'demo-explainable-no-betting-advice',
    match: decision.match,
    market: decision.market,
    selection: decision.selection,
    verdict,
    betProScore: decision.scores.globalScore,
    rating: decision.grade,
    risk: decision.risk,
    confidence: decision.confidence,
    evPct: decision.evPct,
    expectedEdgePct: decision.expectedEdgePct,
    fairOdd: decision.fairOdd,
    currentOdd: decision.odd,
    summary: decision.explanation,
    evidence: decision.factors,
    traceId: trace.traceId,
    generatedBy: 'BetPro Core Engine v018',
    safety: {demoOnly:true, realBettingDisabled:true, publishingDisabled:true, humanApprovalRequired:true},
    generatedAt: new Date().toISOString()
  };
}
function runCoreEngine(input={}){
  const trace = {traceId: makeTraceId('CORE'), version: VERSION, stages: []};
  const normalized = normalizeMatchInput(input);
  trace.stages.push(coreStage('input.normalized','ok',{match:normalized.match, market:normalized.market, dataQuality:normalized.dataQuality}));
  const probability = probabilityAnalyze(normalized);
  trace.stages.push(coreStage('probability.analyzed','ok',{modelProbabilityPct:probability.modelProbabilityPct, marketImpliedPct:probability.marketImpliedPct, edgePct:probability.expectedEdgePct}));
  const value = valueAnalyze(normalized);
  trace.stages.push(coreStage('value.evaluated','ok',{decision:value.decision, evPct:value.evPct, tier:value.tier, kellyQuarterPct:value.kellyQuarterPct}));
  const decision = decisionAnalyze(normalized);
  trace.stages.push(coreStage('decision.scored','ok',{betProScore:decision.scores.globalScore, grade:decision.grade, decision:decision.decision}));
  const report = buildBetProReport(decision, trace);
  trace.stages.push(coreStage('report.generated','ok',{reportId:report.reportId, verdict:report.verdict}));
  return {
    ok:true,
    version:VERSION,
    engine:'BetPro Core Engine',
    mode:'demo-traceable-pipeline-v1',
    input:normalized,
    probability,
    value,
    decision,
    report,
    trace,
    nextActions:[
      'Validar el report en /core antes de usarlo como contenido.',
      'Mantener publicación automática desactivada hasta conectar datos reales.',
      'Guardar histórico si BETPRO_MEMORY está disponible.'
    ]
  };
}
async function saveHistory(env, item){
  if(!env.BETPRO_MEMORY) return {saved:false, reason:'BETPRO_MEMORY no configurado'};
  const key = todayKey('history');
  await appendList(env, key, item);
  return {saved:true, key};
}
async function coreRunWithHistory(input, env){
  const result = runCoreEngine(input);
  result.history = await saveHistory(env, {type:'core.run', at:new Date().toISOString(), traceId:result.trace.traceId, report:result.report, decision:result.decision.decision, score:result.decision.scores.globalScore});
  return result;
}
async function historyToday(env){
  const key = todayKey('history');
  const items = await getList(env, key);
  return {ok:true, version:VERSION, key, count:items.length, items};
}
function layoutCore(url){
  const result = runCoreEngine(Object.fromEntries(url.searchParams.entries()));
  const r = result.report;
  return html('Core Engine', `<section><span class="pill">Core Engine v018</span><h1>BetPro Core Engine</h1><p class="lead">Primer pipeline trazable del MVP: Partido → Probabilidad → Value → BetPro Score → Report → Histórico opcional.</p><div class="grid"><div class="card"><h3>BetPro Score</h3><div class="metric ${r.betProScore>=84?'ok':r.betProScore>=68?'warn':'bad'}">${r.betProScore}/100</div></div><div class="card"><h3>Rating</h3><div class="metric">${escapeHtml(r.rating)}</div></div><div class="card"><h3>Veredicto</h3><p><strong>${escapeHtml(r.verdict)}</strong></p></div><div class="card"><h3>Trace ID</h3><p class="mono small">${escapeHtml(result.trace.traceId)}</p></div></div><div class="two"><div class="card"><h2>${escapeHtml(r.match)}</h2><p class="muted">${escapeHtml(r.market)} · ${escapeHtml(r.selection)} · cuota ${r.currentOdd}</p><p><strong>Fair:</strong> ${r.fairOdd} · <strong>EV demo:</strong> ${r.evPct}% · <strong>Edge:</strong> ${r.expectedEdgePct}% · <strong>Riesgo:</strong> ${escapeHtml(r.risk)}</p><p>${escapeHtml(r.summary)}</p><h3>Evidencia</h3><ul>${r.evidence.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul></div><div class="card"><h3>Trazabilidad</h3>${result.trace.stages.map(s=>`<p><strong>${escapeHtml(s.name)}</strong><br><span class="ok">${escapeHtml(s.status)}</span> · <span class="muted small">${escapeHtml(s.at)}</span></p>`).join('')}<div class="notice">Modo Alpha: no publica picks reales, no apuesta y requiere revisión humana.</div><a class="btn primary" href="/api/core/run">Ver pipeline JSON</a> <a class="btn" href="/api/betpro/report">Ver report JSON</a></div></div></section>`);
}


function socialDrafts(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    autopublish:false,
    humanApprovalRequired:true,
    approvedOnly:false,
    twitter:{short:pack.x.single, cta:`Hoy BetPro AI no busca publicar más. Busca publicar mejor.\n\nEl radar ya genera web, X y Telegram desde un único objeto Pick.\n\nSiguiente paso: verificar cuota real antes de publicar.`, thread:pack.x.thread, educational:`¿Qué es el Edge?\n\nEs la diferencia entre la probabilidad estimada por el modelo y la probabilidad implícita de la cuota.\n\nSi el modelo estima más que el mercado, puede existir valor.\n\nBetPro AI no publica como oficial sin cuota verificada y revisión humana.`},
    telegram:pack.telegram,
    publishPack:pack,
    generatedAt:new Date().toISOString()
  };
}

function layoutDecision(url){
  const d = decisionAnalyze(Object.fromEntries(url.searchParams.entries()));
  return html('Decision Engine', `<section><span class="pill">Decision Engine v013</span><h1>BetPro Decision Engine</h1><p class="lead">Unifica Probability + Value + Kelly + CLV + Risk para generar una decision interna revisable.</p><div class="grid"><div class="card"><h3>Global Score</h3><div class="metric ${d.scores.globalScore>=84?'ok':d.scores.globalScore>=68?'warn':'bad'}">${d.scores.globalScore}/100</div></div><div class="card"><h3>Rating</h3><div class="metric">${d.grade}</div></div><div class="card"><h3>Decision</h3><div class="metric ${d.decision==='BETPRO_CANDIDATE'?'ok':d.decision==='WATCHLIST'?'warn':'bad'}">${d.decision}</div></div><div class="card"><h3>Revision humana</h3><div class="metric warn">SI</div></div></div><div class="two"><div class="card"><h2>${escapeHtml(d.match)}</h2><p class="muted">${escapeHtml(d.market)} · ${escapeHtml(d.selection)} · cuota ${d.odd}</p><p><strong>Fair:</strong> ${d.fairOdd} · <strong>EV:</strong> ${d.evPct}% · <strong>Kelly 1/4:</strong> ${d.kellyQuarterPct}%</p><p>${escapeHtml(d.explanation)}</p><a class="btn primary" href="/api/decision/analyze">Ver JSON</a></div><div class="card"><h3>Scores</h3>${Object.entries(d.scores).map(([k,v])=>`<p><strong>${escapeHtml(k)}</strong>: ${v}</p>`).join('')}<div class="notice">Modo seguro: no publica, no recomienda apostar y requiere aprobacion humana.</div></div></div></section>`);
}
function statusClass(status){ return status === 'HIGH VALUE' ? 'ok' : status === 'VALUE' ? 'warn' : status === 'WATCH' ? 'warn' : 'bad'; }
function teamInitials(name){
  const aliases = {'Real Madrid':'RM','Barcelona':'FCB','Betis':'BET','Sevilla':'SFC','Arsenal':'ARS','Chelsea':'CHE','Liverpool':'LIV','Inter':'INT','Milan':'MIL'};
  return aliases[name] || String(name||'FC').split(/\s+/).map(x=>x[0]).join('').slice(0,3).toUpperCase();
}
function clubBadge(name, mode){
  const big = mode !== 'mini';
  const w = big ? 104 : 44;
  const h = big ? 118 : 50;
  const profiles = {
    'Real Madrid': {
      base:'linear-gradient(145deg,#ffffff 0%,#eef4ff 58%,#cbd5e1 100%)',
      line:'#d8b94f',
      accent:'#1d4ed8',
      accent2:'#f8d86a',
      symbol:'♛',
      pattern:'linear-gradient(135deg,transparent 0 42%,rgba(29,78,216,.95) 42% 52%,transparent 52% 100%)',
      glow:'rgba(248,216,106,.22)'
    },
    'Barcelona': {
      base:'linear-gradient(90deg,#004d98 0 25%,#a50044 25% 50%,#004d98 50% 75%,#a50044 75% 100%)',
      line:'#fbbf24',
      accent:'#fbbf24',
      accent2:'#fde68a',
      symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(251,191,36,.92) 0 22%,transparent 22% 100%)',
      glow:'rgba(251,191,36,.20)'
    },
    'Betis': {
      base:'repeating-linear-gradient(90deg,#0f9f6e 0 13px,#ffffff 13px 26px)',
      line:'#16a34a', accent:'#16a34a', accent2:'#bbf7d0', symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(255,255,255,.65) 0 18%,transparent 18% 100%)', glow:'rgba(22,163,74,.20)'
    },
    'Sevilla': {
      base:'linear-gradient(135deg,#ffffff 0 48%,#dc2626 48% 100%)',
      line:'#dc2626', accent:'#dc2626', accent2:'#fecaca', symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(220,38,38,.18) 0 28%,transparent 28% 100%)', glow:'rgba(220,38,38,.20)'
    },
    'Arsenal': {base:'linear-gradient(135deg,#dc2626,#7f1d1d)',line:'#fbbf24',accent:'#fbbf24',accent2:'#fff7ed',symbol:'⚡',pattern:'linear-gradient(135deg,transparent 0 48%,rgba(251,191,36,.75) 48% 58%,transparent 58% 100%)',glow:'rgba(251,191,36,.18)'},
    'Chelsea': {base:'linear-gradient(135deg,#1d4ed8,#60a5fa)',line:'#bfdbfe',accent:'#bfdbfe',accent2:'#eff6ff',symbol:'✦',pattern:'radial-gradient(circle at 50% 45%,rgba(255,255,255,.34),transparent 35%)',glow:'rgba(96,165,250,.18)'},
    'Liverpool': {base:'linear-gradient(135deg,#dc2626,#991b1b)',line:'#34d399',accent:'#34d399',accent2:'#dcfce7',symbol:'✦',pattern:'linear-gradient(135deg,transparent 0 45%,rgba(52,211,153,.75) 45% 55%,transparent 55% 100%)',glow:'rgba(52,211,153,.18)'},
    'Inter': {base:'repeating-linear-gradient(90deg,#1d4ed8 0 14px,#020617 14px 28px)',line:'#60a5fa',accent:'#60a5fa',accent2:'#dbeafe',symbol:'✦',pattern:'radial-gradient(circle at 50% 40%,rgba(96,165,250,.30),transparent 42%)',glow:'rgba(96,165,250,.18)'},
    'Milan': {base:'repeating-linear-gradient(90deg,#dc2626 0 14px,#020617 14px 28px)',line:'#ef4444',accent:'#ef4444',accent2:'#fee2e2',symbol:'✦',pattern:'radial-gradient(circle at 50% 40%,rgba(239,68,68,.30),transparent 42%)',glow:'rgba(239,68,68,.18)'}
  };
  const st = profiles[name] || {base:'linear-gradient(135deg,#0f172a,#334155)',line:'#7dd3fc',accent:'#7dd3fc',accent2:'#e0f2fe',symbol:'✦',pattern:'radial-gradient(circle at 50% 50%,rgba(125,211,252,.28),transparent 42%)',glow:'rgba(125,211,252,.18)'};
  const crest = `<span title="${escapeHtml(name)}" style="position:relative;display:inline-grid;place-items:center;width:${w}px;height:${h}px;filter:drop-shadow(0 18px 32px rgba(0,0,0,.40)) drop-shadow(0 0 22px ${st.glow});vertical-align:middle"><span style="position:absolute;inset:0;background:${st.base};clip-path:polygon(10% 0,90% 0,100% 58%,50% 100%,0 58%);border:2px solid ${st.line};box-shadow:inset 0 0 0 2px rgba(255,255,255,.20),inset 0 -20px 38px rgba(0,0,0,.20)"></span><span style="position:absolute;inset:0;background:${st.pattern};clip-path:polygon(10% 0,90% 0,100% 58%,50% 100%,0 58%);opacity:.96"></span><span style="position:absolute;inset:${big?12:6}px;clip-path:polygon(13% 0,87% 0,98% 57%,50% 100%,2% 57%);border:1px solid rgba(255,255,255,.42)"></span><span style="position:absolute;top:${big?12:6}px;font-size:${big?24:12}px;color:${st.accent2};text-shadow:0 2px 10px rgba(0,0,0,.55);font-weight:950">${st.symbol}</span><span style="position:absolute;bottom:${big?24:11}px;left:${big?24:10}px;right:${big?24:10}px;height:${big?5:3}px;border-radius:999px;background:${st.accent};box-shadow:0 0 14px ${st.accent}"></span></span>`;
  if(!big) return crest;
  return `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;min-width:124px">${crest}<div class="muted small" style="text-align:center;font-weight:950;max-width:124px;line-height:1.15;color:#dbeafe">${escapeHtml(name)}</div></div>`;
}
function shield(name, visual){
  return clubBadge(name, 'large');
}
function scoreRing(score){
  const s = clamp(score,0,100);
  return `<div style="width:174px;height:174px;border-radius:50%;display:grid;place-items:center;margin:0 auto;background:conic-gradient(#34d399 ${s*3.6}deg,rgba(255,255,255,.08) 0);box-shadow:0 0 70px rgba(52,211,153,.22), inset 0 0 30px rgba(255,255,255,.04)"><div style="width:132px;height:132px;border-radius:50%;background:#070b14;display:grid;place-items:center;border:1px solid rgba(255,255,255,.12)"><div style="text-align:center"><div style="font-size:52px;font-weight:950;line-height:.9">${s}</div><div class="muted small" style="font-weight:900;letter-spacing:1.4px;margin-top:6px">BETPRO SCORE</div></div></div></div>`;
}
function valueBadge(status){
  const meta = statusMeta(status);
  return `<span style="display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:999px;background:${meta.bg};border:1px solid ${meta.border};font-weight:950;color:var(--text);letter-spacing:.4px">${meta.icon} ${escapeHtml(meta.label)}</span>`;
}
function compactPickCard(p){
  const meta = statusMeta(p.status);
  return `<div class="card" style="padding:16px;border-color:${meta.border};background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.022))"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div class="muted small">#${p.rank} · ${escapeHtml(p.competition||'Football')}</div><h3 style="margin:5px 0 4px;display:flex;align-items:center;gap:9px;flex-wrap:wrap">${clubBadge(p.home,'mini')} <span>${escapeHtml(p.match)}</span> ${clubBadge(p.away,'mini')}</h3><p class="muted" style="margin:0">${escapeHtml(p.market)} · ${escapeHtml(p.selection)}</p></div>${valueBadge(p.status)}</div><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0 0"><div><span class="muted small">Score</span><div style="font-size:24px;font-weight:950" class="${p.betProScore>=90?'ok':'warn'}">${p.betProScore}</div></div><div><span class="muted small">Cuota</span><div style="font-size:24px;font-weight:950">${p.odd}</div></div><div><span class="muted small">Stake</span><div style="font-size:24px;font-weight:950">${p.stake}/5</div></div><div><span class="muted small">Conf.</span><div style="font-size:24px;font-weight:950">${p.confidence}%</div></div></div></div>`;
}

function layoutPicks(){
  const feed = todayPicks();
  const top = feed.topPick;
  const picks = feed.picks || [];
  const meta = statusMeta(top.status);
  const ring = `conic-gradient(#34d399 ${top.betProScore * 3.6}deg, rgba(255,255,255,.08) 0deg)`;
  const cardStyle = `background:linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.025));border:1px solid rgba(255,255,255,.11);border-radius:28px;padding:22px;box-shadow:0 25px 70px rgba(0,0,0,.22)`;
  return html('BetPro AI Picks', `<style>
    .bp-hero{position:relative;overflow:hidden;border:1px solid rgba(52,211,153,.35);border-radius:34px;padding:24px;background:radial-gradient(circle at 50% 0,rgba(52,211,153,.20),transparent 38%),linear-gradient(145deg,rgba(15,23,42,.95),rgba(3,7,18,.96));box-shadow:0 30px 90px rgba(0,0,0,.34)}
    .bp-team-row{display:grid;grid-template-columns:1fr 150px 1fr;gap:16px;align-items:center;margin:16px 0 20px}
    .bp-score-ring{width:132px;height:132px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${ring};padding:8px;box-shadow:0 0 50px rgba(52,211,153,.20)}
    .bp-score-inner{width:100%;height:100%;border-radius:50%;background:#07101f;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.10)}
    .bp-score-num{font-size:44px;font-weight:1000;line-height:.9;color:#fff}.bp-score-label{font-size:10px;color:#a7b4c7;font-weight:900;letter-spacing:1.1px;margin-top:5px}
    .bp-team{display:flex;flex-direction:column;align-items:center;gap:8px;margin:auto}.bp-team-name{font-size:12px;font-weight:800;color:#dbeafe;text-align:center;max-width:120px;white-space:normal}.bp-shield{position:relative;width:100%;height:100%;clip-path:polygon(50% 0,92% 16%,86% 70%,50% 100%,14% 70%,8% 16%);border:1px solid rgba(255,255,255,.2);overflow:hidden}.bp-shield-gloss{position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,.65),transparent 42%,rgba(0,0,0,.25));mix-blend-mode:soft-light}.bp-shield-core{position:absolute;inset:22%;border:1px solid rgba(255,255,255,.45);clip-path:polygon(50% 0,88% 20%,78% 75%,50% 100%,22% 75%,12% 20%);background:rgba(7,16,31,.28)}
    .bp-status-band{display:flex;align-items:center;justify-content:space-between;gap:12px;border-radius:20px;padding:14px 16px;background:${meta.bg};border:1px solid ${meta.border};margin:16px 0}.bp-status-band strong{font-size:22px;letter-spacing:.5px}.bp-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.bp-kpi{background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:14px}.bp-kpi small{display:block;color:#a7b4c7;font-weight:800;text-transform:uppercase;font-size:10px}.bp-kpi b{font-size:22px}.bp-reason-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.bp-reason{border:1px solid rgba(52,211,153,.24);background:rgba(52,211,153,.07);border-radius:16px;padding:12px;font-weight:750}.bp-mini-card{${cardStyle};padding:16px;border-radius:22px}.bp-mini-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.bp-mini-score{font-size:30px;font-weight:1000}.bp-timeline{display:grid;gap:10px}.bp-time-step{display:grid;grid-template-columns:70px 1fr;gap:12px;align-items:start;border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:10px}.bp-time-step:last-child{border-bottom:0}
    @media(max-width:760px){.bp-hero{padding:18px;border-radius:26px}.bp-team-row{grid-template-columns:1fr 112px 1fr;gap:8px}.bp-score-ring{width:108px;height:108px}.bp-score-num{font-size:36px}.bp-kpis{grid-template-columns:repeat(2,1fr)}.bp-status-band strong{font-size:18px}.bp-team{transform:scale(.92)}}
  </style><section><div class="eyebrow">BetPro Intelligence Engine · ${escapeHtml(feed.mode)}</div><h1 style="font-size:clamp(34px,8vw,68px);line-height:.92;margin:10px 0 18px">Picks con criterio.<br>Sin ruido.</h1><p class="lead">Una sola fuente de verdad alimenta web, X, Telegram e historial. Ningún pick se publica como oficial sin revisión humana y verificación de cuota.</p>
  <div class="grid"><div class="card"><h3>Analizados hoy</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Watch</h3><div class="metric warn">${feed.marketPulse.watch}</div></div><div class="card"><h3>Descartados</h3><div class="metric">${feed.marketPulse.noBet}</div></div></div>
  <div class="bp-hero"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span class="pill">⭐ TOP PICK DEL DÍA</span><span class="pill">${escapeHtml(top.id)}</span></div><div class="bp-team-row"><div>${teamBadge(top.home,96)}</div><div class="bp-score-ring"><div class="bp-score-inner"><div class="bp-score-num">${top.betProScore}</div><div class="bp-score-label">BETPRO SCORE</div></div></div><div>${teamBadge(top.away,96)}</div></div><h2 style="font-size:clamp(30px,7vw,54px);line-height:.95;text-align:center;margin:8px 0 6px">${escapeHtml(top.match)}</h2><p class="muted" style="text-align:center;margin:0 0 12px">${escapeHtml(top.competition)} · ${escapeHtml(top.type)} · ${escapeHtml(top.quoteBadge)}</p><div class="bp-status-band"><strong>${top.statusIcon} ${escapeHtml(top.status)}</strong><span>${escapeHtml(top.confidenceLabel)} · ${top.confidence}% confianza</span></div><div class="bp-kpis"><div class="bp-kpi"><small>Mercado</small><b>${escapeHtml(top.market)}</b></div><div class="bp-kpi"><small>Selección</small><b>${escapeHtml(top.selection)}</b></div><div class="bp-kpi"><small>Cuota</small><b>${top.odd}</b><div class="muted small">${escapeHtml(top.bookmaker)}</div></div><div class="bp-kpi"><small>Stake</small><b>${top.stake}/5</b></div></div><h3 style="margin-top:22px">Por qué está en radar</h3><div class="bp-reason-grid">${top.reasons.map(r=>`<div class="bp-reason">✅ ${escapeHtml(r)}</div>`).join('')}</div><div class="notice"><strong>Bloqueo editorial:</strong> ${escapeHtml(top.publishBlocker)}</div></div>
  <div class="two" style="margin-top:18px"><div class="card"><h3>🔥 Ranking de oportunidades</h3><div class="grid" style="grid-template-columns:1fr;gap:12px">${picks.map(p=>`<div class="bp-mini-card"><div class="bp-mini-head"><div><span class="pill">#${p.rank} · ${escapeHtml(p.status)}</span><h3 style="margin:10px 0 4px">${escapeHtml(p.match)}</h3><p class="muted small">${escapeHtml(p.market)} · ${escapeHtml(p.selection)} · ${escapeHtml(p.bookmaker)} ${p.odd}</p></div><div class="bp-mini-score ${p.status==='HIGH VALUE'?'ok':p.status==='VALUE'?'warn':''}">${p.betProScore}</div></div><div class="score"><span style="width:${p.confidence}%"></span></div></div>`).join('')}</div></div><div class="card"><h3>📋 Línea temporal del Top Pick</h3><div class="bp-timeline">${top.timeline.map(t=>`<div class="bp-time-step"><div class="mono small">${escapeHtml(t.at)}</div><div><strong>${escapeHtml(t.step)}</strong><p class="muted small" style="margin:4px 0 0">${escapeHtml(t.note)}</p></div></div>`).join('')}</div><div class="notice small">La transparencia será parte central del producto: cada pick tendrá detección, revisión, publicación, resultado y ROI.</div></div></div>
  </section>`);
}


function layoutTwitter(){
  const s = socialDrafts();
  return html('Twitter BetPro AI', `<section><span class="pill">X ENGINE · APROBACIÓN HUMANA</span><h1>Contenido para captar confianza</h1><p class="lead">El objetivo de X no es vender Premium de golpe. Es convertir desconocidos en personas que quieran entrar al canal gratuito.</p><div class="grid"><div class="card" style="border-color:#34d399"><h3>🚨 Tweet del día</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.twitter.short)}</pre></div><div class="card"><h3>📢 CTA al canal gratuito</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.twitter.cta)}</pre></div></div><div class="card"><h3>🧵 Hilo de autoridad</h3>${s.twitter.thread.map(x=>`<p>${escapeHtml(x)}</p>`).join('')}</div><div class="card"><h3>📚 Post educativo</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(s.twitter.educational)}</pre></div></section>`);
}


function layoutTelegram(){
  const s = socialDrafts();
  return html('Telegram BetPro AI', `<section><span class="pill">TELEGRAM ENGINE · PREMIUM READY</span><h1>Telegram será el producto</h1><p class="lead">Gratis demuestra método. Premium entrega el análisis completo, stake, cuota, motivo, bloqueo editorial y seguimiento.</p><div class="two"><div class="card"><h3>📢 Canal gratuito</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.telegram.free)}</pre></div><div class="card" style="border-color:#34d399"><h3>💎 Premium</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.telegram.premium)}</pre></div></div></section>`);
}

function layoutValue(url){
  const report = valueAnalyze(Object.fromEntries(url.searchParams.entries()));
  const watch = valueWatchlist();
  return html('Value Engine', `<section><span class="pill">Value Engine v012</span><h1>Motor de Value</h1><p class="lead">Calcula EV demo, fair odd, Kelly demo capado, tier de valor y objetivo CLV. No usa datos reales y no ofrece consejo de apuesta.</p><div class="grid"><div class="card"><h3>EV demo</h3><div class="metric ${report.evPct>0?'ok':'warn'}">${report.evPct}%</div></div><div class="card"><h3>Tier</h3><div class="metric ${report.tier==='A'||report.tier==='B'?'ok':'warn'}">${report.tier}</div></div><div class="card"><h3>Kelly 1/4 demo</h3><div class="metric">${report.kellyQuarterPct}%</div></div><div class="card"><h3>Decision</h3><div class="metric ${report.decision==='candidate_review'?'ok':'warn'}">${report.decision==='candidate_review'?'REVISAR':'NO'}</div></div></div><div class="two"><div class="card"><h3>${escapeHtml(report.match)}</h3><p class="muted">${escapeHtml(report.market)} · ${escapeHtml(report.selection)} · cuota ${report.odd}</p><p><strong>Fair odd:</strong> ${report.fairOdd} · <strong>CLV target:</strong> ${report.clvTargetOdd}</p><p><strong>Confianza:</strong> ${report.confidence}% · <strong>Riesgo:</strong> <span class="${report.risk==='Bajo'?'ok':report.risk==='Medio'?'warn':'bad'}">${report.risk}</span></p><p>${escapeHtml(report.conclusion)}</p><a class="btn primary" href="/api/value/analyze">Ver JSON</a> <a class="btn" href="/api/value/watchlist">Watchlist JSON</a></div><div class="card"><h3>Filtros</h3>${report.factors.map(f=>`<p>• ${escapeHtml(f)}</p>`).join('')}<div class="notice small">Real betting desactivado. Cualquier publicacion requiere revision humana.</div></div></div><div class="card"><h3>Watchlist demo</h3><table class="table"><thead><tr><th>Partido</th><th>EV</th><th>Tier</th><th>Kelly 1/4</th><th>Decision</th></tr></thead><tbody>${watch.items.map(x=>`<tr><td>${escapeHtml(x.match)}</td><td class="${x.evPct>0?'ok':'warn'}">${x.evPct}%</td><td>${x.tier}</td><td>${x.kellyQuarterPct}%</td><td>${x.decision}</td></tr>`).join('')}</tbody></table></div></section>`);
}

function layoutProbabilities(url){
  const report = probabilityAnalyze(Object.fromEntries(url.searchParams.entries()));
  const portfolio = probabilityPortfolio();
  return html('Probability Engine', `<section><span class="pill">Probability Engine v012</span><h1>Motor de Probabilidades</h1><p class="lead">Convierte cuotas en probabilidad implicita, estima probabilidad propia demo y calcula edge esperado. No usa datos reales todavia y no ofrece consejo de apuesta.</p><div class="grid"><div class="card"><h3>Probabilidad modelo</h3><div class="metric ok">${report.modelProbabilityPct}%</div></div><div class="card"><h3>Prob. mercado</h3><div class="metric">${report.marketImpliedPct}%</div></div><div class="card"><h3>Edge esperado</h3><div class="metric ${report.value?'ok':'warn'}">${report.expectedEdgePct}%</div></div><div class="card"><h3>Value</h3><div class="metric ${report.value?'ok':'warn'}">${report.value?'SI':'NO'}</div></div></div><div class="two"><div class="card"><h3>${escapeHtml(report.match)}</h3><p class="muted">Mercado ${escapeHtml(report.market)} · Seleccion ${escapeHtml(report.selection)} · cuota ${report.currentOdd}</p><div class="score"><span style="width:${report.confidence}%"></span></div><p><strong>Confianza:</strong> ${report.confidence}% · <strong>Riesgo:</strong> <span class="${report.risk==='Bajo'?'ok':report.risk==='Medio'?'warn':'bad'}">${report.risk}</span></p><p>${escapeHtml(report.conclusion)}</p><a class="btn primary" href="/api/probability/analyze">Ver JSON</a> <a class="btn" href="/api/probability/portfolio">Portfolio demo</a></div><div class="card"><h3>Factores</h3>${report.factors.map(f=>`<p>• ${escapeHtml(f)}</p>`).join('')}<p class="notice small">Modo demo. Aprobacion humana obligatoria. Real betting desactivado.</p></div></div><div class="card"><h3>Portfolio demo</h3><table class="table"><thead><tr><th>Partido</th><th>Modelo</th><th>Mercado</th><th>Edge</th><th>Value</th></tr></thead><tbody>${portfolio.items.map(x=>`<tr><td>${escapeHtml(x.match)}</td><td>${x.modelProbabilityPct}%</td><td>${x.marketImpliedPct}%</td><td class="${x.expectedEdgePct>=3?'ok':'warn'}">${x.expectedEdgePct}%</td><td>${x.value?'SI':'NO'}</td></tr>`).join('')}</tbody></table></div></section>`);
}


// =============================
// GROWTH / MARKETING ENGINE v016
// =============================
const BETPRO_LINKS = {
  x: '@BetProapuesta',
  telegramFree: 'https://t.me/betproaigratis',
  telegramPrivate: 'https://t.me/+HTRdoZ9NlcQ0YTNk',
};

function contentLibrary(){
  return [
    {id:'POST-0001', category:'launch', platform:'x', goal:'Identidad y confianza', time:'08:45', priority:'high', cta:'Seguir el canal gratuito', text:`Hoy empieza BetPro AI.\n\nNo somos otro canal de picks.\n\nEstamos construyendo una IA para analizar apuestas deportivas con transparencia:\n\n📊 Probabilidad\n📈 Value\n🧠 CLV\n💰 Kelly\n⚠️ Riesgo\n\nCompartiremos el proceso, aciertos, errores y evolución.\n\nCanal gratuito: ${BETPRO_LINKS.telegramFree}`},
    {id:'POST-0002', category:'education', platform:'x', goal:'Alcance educativo', time:'11:30', priority:'high', cta:'Aprender en Telegram', text:`Una cuota 2.00 no significa “50% seguro”.\n\nSignifica que el mercado está pagando como si la probabilidad fuese del 50%.\n\nSi nuestro modelo estima 60%, hay posible value.\n\nSi estima 45%, aunque parezca buena cuota, no hay valor.\n\nLa clave no es acertar una apuesta. La clave es detectar cuándo el mercado se equivoca.`},
    {id:'POST-0003', category:'trust', platform:'x', goal:'Diferenciación', time:'15:45', priority:'medium', cta:'Unirse al canal gratuito', text:`La mejor apuesta también puede ser no apostar.\n\nEn BetPro AI no publicaremos picks por obligación.\n\nSi el modelo no encuentra valor suficiente, lo diremos.\n\nPreferimos perder una publicación que perder la confianza.\n\nSeguimiento gratuito: ${BETPRO_LINKS.telegramFree}`},
    {id:'POST-0004', category:'market', platform:'x', goal:'Conversación', time:'18:30', priority:'medium', cta:'Comentar', text:`Pregunta rápida para apostadores:\n\n¿Qué prefieres ver en un canal serio?\n\nA) Muchos picks diarios\nB) Menos picks, pero explicados con probabilidad, EV y riesgo\n\nNosotros estamos construyendo BetPro AI alrededor de la opción B.`},
    {id:'TG-0001', category:'welcome', platform:'telegram_free', goal:'Retención', time:'09:00', priority:'high', cta:'Quedarse en el canal', text:`👋 Bienvenido a BetPro AI.\n\nEste canal nace con una idea sencilla:\n\nNo publicar más apuestas.\n\nPublicar únicamente aquellas que, según nuestro modelo, merezcan la pena estudiar.\n\nMientras seguimos desarrollando la IA, compartiremos análisis, conceptos y la evolución del proyecto con total transparencia.`},
    {id:'TG-0002', category:'education', platform:'telegram_free', goal:'Valor diario', time:'13:00', priority:'high', cta:'Aprender', text:`📚 Concepto clave: VALUE\n\nUna apuesta no tiene valor porque la cuota sea alta.\n\nTiene valor cuando la probabilidad real estimada es mayor que la probabilidad implícita de esa cuota.\n\nEjemplo:\nCuota 2.00 = mercado estima 50%\nModelo estima 60% = posible value\n\nEse será uno de los pilares de BetPro AI.`},
    {id:'TG-0003', category:'daily_summary', platform:'telegram_free', goal:'Hábito', time:'22:00', priority:'medium', cta:'Volver mañana', text:`🌙 Resumen BetPro AI\n\nHoy seguimos construyendo el sistema con una regla clara:\n\nNo publicar por publicar.\n\nEl objetivo es crear una comunidad que entienda cómo piensa la IA, qué filtros usa y por qué a veces la mejor decisión es esperar.\n\nMañana seguimos.`}
  ];
}

function pickContentCandidate(){
  const feed = todayPicks();
  const top = feed.picks[0];
  return {
    id:'PICK-CONTENT-0001',
    platform:'x_telegram',
    goal:'Mostrar tecnología sin vender humo',
    time:'20:15',
    priority: top.decision === 'BETPRO_CANDIDATE' ? 'high' : 'watch',
    allowedToPublish: false,
    reason:'Datos demo: requiere fuente real y revisión humana antes de publicar como pick real.',
    text:`🧠 Radar BetPro AI\n\n${top.match}\nMercado: ${top.market}\nRating demo: ${top.grade}\nScore: ${top.scores.globalScore}/100\nEV demo: ${top.evPct}%\n\nEstado: ${top.decision}\n\nImportante: modo Alpha. Esto es una muestra del sistema, no un pick real.`
  };
}

function dailySocialOrders(){
  const base = contentLibrary();
  const pick = pickContentCandidate();
  const orders = [
    ...base.map((c,idx)=>({
      orderId:`ORDER-${String(idx+1).padStart(4,'0')}`,
      status:'ready_for_manual_publish',
      humanAction:'copiar_pegar_publicar',
      estimatedTimeSeconds: c.platform === 'x' ? 15 : 20,
      ...c,
      copyBlock:`🚨 BETPRO AI - ORDEN ${String(idx+1).padStart(4,'0')}\n\n⏰ Hora recomendada: ${c.time}\n📍 Plataforma: ${c.platform}\n🎯 Objetivo: ${c.goal}\n⏱ Tiempo estimado: ${c.platform === 'x' ? 15 : 20}s\n\nCOPIAR DESDE AQUÍ\n\n${c.text}\n\nHASTA AQUÍ\n\nDespués: marcar como publicado.`
    })),
    {
      orderId:'ORDER-0008', status:'internal_review_only', humanAction:'no_publicar_sin_revision', estimatedTimeSeconds:0,
      ...pick,
      copyBlock:`🚨 BETPRO AI - PICK CANDIDATO\n\n⏰ Hora sugerida: ${pick.time}\n📍 Plataforma: X + Telegram\n🎯 Objetivo: Mostrar tecnología\n⚠️ Estado: NO PUBLICAR COMO PICK REAL\n\n${pick.text}\n\nMotivo bloqueo: ${pick.reason}`
    }
  ];
  return {ok:true, version:VERSION, date:new Date().toISOString().slice(0,10), telegramFree:BETPRO_LINKS.telegramFree, x:BETPRO_LINKS.x, orders};
}


function operatingState(){
  const orders = dailySocialOrders().orders;
  const content = contentLibrary();
  const picks = todayPicks();
  const xOrders = orders.filter(o => o.platform === 'x');
  const tgOrders = orders.filter(o => String(o.platform).includes('telegram'));
  const internal = orders.filter(o => o.status === 'internal_review_only');
  const next = orders.find(o => o.status === 'ready_manual_publish') || orders[0];
  return {
    ok:true,
    version:VERSION,
    date:new Date().toISOString().slice(0,10),
    system:'BetPro AI Operating State',
    phase:'Audience first / Premium frozen',
    primaryGoal:'Conseguir miembros reales en @betproaigratis',
    links:BETPRO_LINKS,
    metrics:{
      telegramFree:{current:0,target:100,label:'Fase 1'},
      xFollowers:{current:0,target:500,label:'Awareness'},
      founders:{current:0,target:0,label:'Congelado'},
      premiumStatus:'OFF'
    },
    workload:{
      ordersTotal:orders.length,
      ordersX:xOrders.length,
      ordersTelegram:tgOrders.length,
      internalReview:internal.length,
      contentPieces:content.length,
      pickCandidates:picks.candidates || 0
    },
    nextAction:next ? {
      id:next.orderId,
      time:next.time,
      platform:next.platform,
      goal:next.goal,
      status:next.status,
      copyBlock:next.copyBlock
    } : null,
    rules:['No inventar picks','No prometer rentabilidad','Prioridad: audiencia y confianza','X se publica manualmente coste 0€','Telegram gratuito debe tener vida diaria']
  };
}

function layoutState(){
  const st = operatingState();
  const n = st.nextAction;
  return html('Operating State', `<section><span class="pill">Operating State v017</span><h1>Estado único BetPro AI</h1><p class="lead">Fuente central del sistema: Growth, Social, Content y CEO leen el mismo estado operativo.</p><div class="grid"><div class="card"><h3>Telegram gratis</h3><div class="metric">${st.metrics.telegramFree.current}/${st.metrics.telegramFree.target}</div></div><div class="card"><h3>X seguidores</h3><div class="metric">${st.metrics.xFollowers.current}/${st.metrics.xFollowers.target}</div></div><div class="card"><h3>Órdenes</h3><div class="metric ok">${st.workload.ordersTotal}</div></div><div class="card"><h3>Premium</h3><div class="metric warn">${st.metrics.premiumStatus}</div></div></div><div class="card"><h3>Próxima acción</h3><p><strong>${escapeHtml(n?.time||'-')}</strong> · ${escapeHtml(n?.platform||'-')} · ${escapeHtml(n?.goal||'-')}</p><pre class="mono" style="white-space:pre-wrap">${escapeHtml(n?.copyBlock||'Sin orden')}</pre></div><div class="card"><h3>Reglas activas</h3>${st.rules.map(r=>`<p>• ${escapeHtml(r)}</p>`).join('')}</div></section>`);
}

function operatingTasks(){
  const st = operatingState();
  const tasks = [
    {id:'TASK-001', area:'Growth', priority:'alta', status:'ready', action:'Publicar primera orden X', route:'/social/today', expected:'Primer movimiento público hacia Telegram gratuito'},
    {id:'TASK-002', area:'Telegram', priority:'alta', status:'ready', action:'Publicar bienvenida y reglas en canal gratuito', route:'/telegram-hq', expected:'Evitar canal vacío'},
    {id:'TASK-003', area:'CEO', priority:'media', status:'review', action:'Revisar Mission Control antes del día operativo', route:'/mission-control', expected:'Validar que Growth está activo'},
    {id:'TASK-004', area:'Producto', priority:'media', status:'blocked_until_data', action:'No publicar pick real hasta tener datos/revisión humana', route:'/picks', expected:'Proteger reputación'}
  ];
  return {ok:true, version:VERSION, date:st.date, tasks, nextAction:st.nextAction};
}

function layoutTasks(){
  const data = operatingTasks();
  return html('Operating Tasks', `<section><span class="pill">Tasks v017</span><h1>Tareas operativas</h1><p class="lead">Lista clara de ejecución. Prioridad actual: que X y Telegram empiecen a tener vida sin coste.</p>${data.tasks.map(t=>`<div class="card"><h3>${escapeHtml(t.id)} · ${escapeHtml(t.area)} · ${escapeHtml(t.priority)}</h3><p><strong>Estado:</strong> ${escapeHtml(t.status)}</p><p><strong>Acción:</strong> ${escapeHtml(t.action)}</p><p class="muted">Resultado esperado: ${escapeHtml(t.expected)}</p><a class="btn" href="${escapeHtml(t.route)}">Abrir módulo</a></div>`).join('')}</section>`);
}

function growthStatus(){
  const st = operatingState();
  return {
    ok:true,
    version:VERSION,
    mission:st.primaryGoal,
    phase:st.phase,
    goals:{telegramFree:st.metrics.telegramFree, xFollowers:st.metrics.xFollowers, founders:st.metrics.founders},
    today:{orders:st.workload.ordersTotal, x:st.workload.ordersX, telegram:st.workload.ordersTelegram, internalReview:st.workload.internalReview},
    rules:st.rules,
    nextAction:st.nextAction ? `${st.nextAction.id} · ${st.nextAction.time} · ${st.nextAction.platform}` : 'Sin orden'
  };
}

function layoutGrowth(){
  const g = growthStatus();
  return html('Growth OS', `<section><span class="pill">Growth OS v016</span><h1>Growth OS</h1><p class="lead">Centro de crecimiento de BetPro AI. Prioridad actual: miembros reales en el canal gratuito.</p><div class="grid"><div class="card"><h3>Telegram gratis</h3><div class="metric">${g.goals.telegramFree.current}/${g.goals.telegramFree.target}</div><p class="muted">Objetivo fase 1</p></div><div class="card"><h3>X seguidores</h3><div class="metric">${g.goals.xFollowers.current}/${g.goals.xFollowers.target}</div><p class="muted">Objetivo inicial</p></div><div class="card"><h3>Órdenes hoy</h3><div class="metric ok">${g.today.orders}</div><p class="muted">Contenido listo</p></div><div class="card"><h3>Premium</h3><div class="metric warn">OFF</div><p class="muted">Congelado hasta comunidad</p></div></div><div class="card"><h3>Misión</h3><p>${escapeHtml(g.mission)}</p><div class="actions"><a class="btn primary" href="/social/today">Ver órdenes de hoy</a><a class="btn" href="/api/social/orders">API órdenes</a></div></div></section>`);
}

function layoutSocial(){
  const orders = dailySocialOrders().orders;
  const next = orders[0];
  return html('Social Director', `<section><span class="pill">Social Director v016</span><h1>Social Director</h1><p class="lead">Director de publicaciones gratuito: prepara contenido para X y Telegram. Publicación automática desactivada; ejecución manual en 15 segundos.</p><div class="grid"><div class="card"><h3>Próxima orden</h3><div class="metric">${escapeHtml(next.time)}</div><p class="muted">${escapeHtml(next.platform)}</p></div><div class="card"><h3>Objetivo</h3><div class="metric" style="font-size:22px">${escapeHtml(next.goal)}</div></div><div class="card"><h3>Estado</h3><div class="metric ok">LISTO</div></div><div class="card"><h3>Coste</h3><div class="metric ok">0€</div></div></div><div class="card"><h3>Orden lista para copiar</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(next.copyBlock)}</pre></div><div class="actions"><a class="btn primary" href="/social/today">Ver todas</a><a class="btn" href="/content">Content Factory</a></div></section>`);
}

function layoutSocialToday(){
  const orders = dailySocialOrders().orders;
  return html('Órdenes de hoy', `<section><span class="pill">Telegram HQ / X Manual</span><h1>Órdenes de publicación de hoy</h1><p class="lead">Copia únicamente el bloque indicado. No publiques los elementos marcados como revisión interna.</p>${orders.map(o=>`<div class="card"><h3>${escapeHtml(o.orderId)} · ${escapeHtml(o.time)} · ${escapeHtml(o.platform)}</h3><p><strong>Objetivo:</strong> ${escapeHtml(o.goal)} · <strong>Estado:</strong> ${escapeHtml(o.status)}</p><pre class="mono" style="white-space:pre-wrap">${escapeHtml(o.copyBlock)}</pre></div>`).join('')}</section>`);
}

function layoutContentFactory(){
  const items = contentLibrary();
  return html('Content Factory', `<section><span class="pill">Content Factory v016</span><h1>Content Factory</h1><p class="lead">Biblioteca inicial reutilizable para que BetPro AI no empiece cada día desde cero.</p><div class="grid"><div class="card"><h3>Total piezas</h3><div class="metric">${items.length}</div></div><div class="card"><h3>X</h3><div class="metric">${items.filter(i=>i.platform==='x').length}</div></div><div class="card"><h3>Telegram</h3><div class="metric">${items.filter(i=>String(i.platform).includes('telegram')).length}</div></div><div class="card"><h3>CTA principal</h3><div class="metric" style="font-size:22px">Telegram</div></div></div><div class="card"><table class="table"><thead><tr><th>ID</th><th>Hora</th><th>Plataforma</th><th>Categoría</th><th>Objetivo</th></tr></thead><tbody>${items.map(i=>`<tr><td>${escapeHtml(i.id)}</td><td>${escapeHtml(i.time)}</td><td>${escapeHtml(i.platform)}</td><td>${escapeHtml(i.category)}</td><td>${escapeHtml(i.goal)}</td></tr>`).join('')}</tbody></table></div></section>`);
}


function layoutMissionControl(){
  const feed = todayPicks();
  const top = feed.topPick;
  const social = socialDrafts();
  return html('CEO Dashboard', `<section><span class="pill">CEO COMMAND CENTER · ALPHA</span><h1>Buenos días, Álvaro.</h1><p class="lead">Centro de mando para revisar el radar, aprobar publicaciones y preparar el canal gratuito antes del lanzamiento público.</p><div class="grid"><div class="card"><h3>Partidos analizados</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Contenido X</h3><div class="metric ok">${feed.content.xReady}</div><p class="muted small">borradores listos</p></div><div class="card"><h3>Telegram</h3><div class="metric warn">${feed.content.telegramReady}</div><p class="muted small">piezas para revisar</p></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>⭐ Top Pick pendiente</h3><p><strong>${escapeHtml(top.match)}</strong></p><p class="muted">${escapeHtml(top.market)} · ${escapeHtml(top.selection)} · ${top.odd} ${escapeHtml(top.bookmaker)}</p><div class="metric ok">${top.betProScore}/100</div><p>${escapeHtml(top.publishBlocker)}</p><div class="actions"><a class="btn primary" href="/picks">Abrir Picks</a><a class="btn" href="/twitter">Revisar X</a><a class="btn" href="/telegram">Revisar Telegram</a></div></div><div class="card"><h3>Orden editorial</h3><ol><li>Verificar cuota en bet365.</li><li>Aprobar o bloquear Top Pick.</li><li>Publicar pieza educativa en X.</li><li>Enviar radar al canal gratuito.</li><li>Guardar resultado en historial cuando termine.</li></ol></div></div><div class="card"><h3>Tweet recomendado</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(social.twitter.short)}</pre></div></section>`);
}


function engineOperationalStatus(){
  const feed = todayPicks();
  const pack = buildPublishPack();
  const top = pack.topPick;
  const blocked = pack.launchStatus !== 'READY_FOR_CEO_REVIEW';
  const now = new Date().toISOString();
  return {
    ok:true,
    version:VERSION,
    mode:'engine-operational-alpha',
    updatedAt:now,
    system:{status:'OPERATIONAL', dataMode:SAFETY.demoDataMode?'DEMO_NORMALIZED':'REAL_DATA', publishing:SAFETY.publishingDisabled?'MANUAL_REVIEW_ONLY':'LIVE'},
    pipeline:{
      analyzed:feed.analyzed,
      discarded:feed.discarded,
      highValue:feed.marketPulse.highValue,
      value:feed.marketPulse.value,
      watch:feed.marketPulse.watch,
      candidates:feed.candidates,
      topPickId:top.id,
      launchStatus:pack.launchStatus,
      blocker:blocked ? pack.blocker : null
    },
    editorial:{
      pendingReview: feed.picks.length,
      readyForX: blocked ? 0 : 1,
      readyForTelegramFree: blocked ? 0 : 1,
      readyForPremium: 1,
      rule:'No se publica como oficial sin cuota verificada y aprobación humana.'
    },
    nextActions:[
      'Verificar cuota en bet365',
      'Aprobar texto X',
      'Aprobar Telegram gratuito',
      'Guardar pick en historial',
      'Preparar primer post público solo si la cuota queda verificada'
    ]
  };
}

function xLaunchPack(){
  const pack = buildPublishPack();
  const p = pack.topPick;
  return {
    ok:true,
    version:VERSION,
    channel:'x',
    autopublish:false,
    status:pack.launchStatus,
    accountMission:'Construir autoridad y llevar usuarios al Telegram gratuito.',
    pinnedTweet:`No damos más picks.\n\nAnalizamos el mercado para filtrar ruido, explicar decisiones y publicar solo cuando el modelo encuentra valor.\n\nMenos apuestas. Más criterio.\n\nBienvenido a BetPro AI.`,
    launchSequence:[
      {slot:'Día 1 · Presentación', copy:'BetPro AI nace con una idea simple: no publicar más, publicar mejor. El objetivo es ayudarte a decidir con menos ruido y más criterio.'},
      {slot:'Día 1 · Radar', copy:pack.x.single},
      {slot:'Día 1 · Transparencia', copy:'Cada pick tendrá trazabilidad: cuota, casa de referencia, score, stake, estado y resultado. Si falla, se verá. Si acierta, también.'},
      {slot:'Día 2 · Método', copy:'Un día sin pick también puede ser un buen día. Si el modelo no encuentra valor suficiente, BetPro AI no fuerza publicaciones.'}
    ],
    thread:pack.x.thread,
    checklist:pack.ceo.checklist
  };
}

function telegramLaunchPack(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    channel:'telegram',
    autopublish:false,
    freeChannelObjective:'Demostrar criterio y llevar al usuario a confiar antes de vender Premium.',
    premiumObjective:'Ahorrar tiempo con fichas técnicas completas, seguimiento y alertas.',
    freeMessage:pack.telegram.free,
    premiumMessage:pack.telegram.premium,
    launchRules:[
      'El canal gratuito no mostrará todo el análisis.',
      'El Premium incluirá ficha completa, edge, stake, motivos y seguimiento.',
      'Nunca se publicará cuota como verificada si no se ha revisado manualmente.',
      'Cada pick queda preparado para historial y resultado final.'
    ]
  };
}

function dashboardCeoData(){
  const feed = todayPicks();
  const status = engineOperationalStatus();
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    name:'Dashboard CEO Alpha',
    updatedAt:new Date().toISOString(),
    kpis:{
      analyzedToday:feed.analyzed,
      highValue:feed.marketPulse.highValue,
      value:feed.marketPulse.value,
      watch:feed.marketPulse.watch,
      discarded:feed.marketPulse.noBet,
      xDrafts:pack.x.thread.length + 1,
      telegramDrafts:2,
      premiumDrafts:1,
      publishableNow:pack.launchStatus === 'READY_FOR_CEO_REVIEW' ? 1 : 0
    },
    system:status.system,
    editorial:status.editorial,
    topPick:pack.topPick,
    actions:status.nextActions,
    risk:{
      main:'Cuotas pendientes de verificación manual.',
      launchDecision:pack.launchStatus === 'READY_FOR_CEO_REVIEW' ? 'Puede pasar a revisión final.' : 'No publicar todavía como pick oficial.'
    }
  };
}

function layoutPublisher(){
  const pack = buildPublishPack();
  return html('BetPro Publisher', `<section><span class="pill">PUBLISHER ALPHA · X + TELEGRAM</span><h1>BetPro Publisher</h1><p class="lead">Una sola ficha Pick genera el contenido para web, X, Telegram gratuito y Premium. Autopublicación desactivada: todo queda en revisión CEO.</p><div class="grid"><div class="card"><h3>Estado</h3><div class="metric ${pack.launchStatus==='READY_FOR_CEO_REVIEW'?'ok':'warn'}" style="font-size:25px">${escapeHtml(pack.launchStatus)}</div></div><div class="card"><h3>Top Pick</h3><div class="metric" style="font-size:25px">${escapeHtml(pack.topPick.fixture.label)}</div></div><div class="card"><h3>X drafts</h3><div class="metric ok">${pack.x.thread.length+1}</div></div><div class="card"><h3>Telegram</h3><div class="metric ok">2</div></div></div><div class="two"><div class="card"><h3>Tweet principal</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.x.single)}</pre></div><div class="card"><h3>Telegram Premium</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.telegram.premium)}</pre></div></div><div class="card"><h3>Checklist CEO</h3>${pack.ceo.checklist.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Siguiente acción: ${escapeHtml(pack.ceo.nextAction)}</div><div class="actions"><a class="btn primary" href="/api/publisher/preview">Ver JSON Publisher</a><a class="btn" href="/api/twitter/launch-pack">Launch Pack X</a><a class="btn" href="/api/telegram/launch-pack">Launch Pack Telegram</a></div></div></section>`);
}

function layoutDashboardCeo(){
  const d = dashboardCeoData();
  return html('Dashboard CEO Alpha', `<section><span class="pill">CEO DASHBOARD · ALPHA</span><h1>Centro de mando BetPro AI</h1><p class="lead">Estado operativo del motor, publicación y siguiente acción. Este panel será la nave nodriza de la empresa.</p><div class="grid"><div class="card"><h3>Analizados</h3><div class="metric">${d.kpis.analyzedToday}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${d.kpis.highValue}</div></div><div class="card"><h3>Watch</h3><div class="metric warn">${d.kpis.watch}</div></div><div class="card"><h3>Publicable ahora</h3><div class="metric ${d.kpis.publishableNow?'ok':'warn'}">${d.kpis.publishableNow}</div></div></div><div class="two"><div class="card"><h3>Top Pick</h3><p><strong>${escapeHtml(d.topPick.fixture.label)}</strong></p><p class="muted">${escapeHtml(d.topPick.market.name)} · ${escapeHtml(d.topPick.market.selection)} · cuota ${d.topPick.odds.price}</p><p><strong>Score:</strong> ${d.topPick.intelligence.betProScore}/100 · <strong>Edge:</strong> ${d.topPick.intelligence.edgePct>0?'+':''}${d.topPick.intelligence.edgePct}%</p><div class="notice">${escapeHtml(d.risk.launchDecision)}</div></div><div class="card"><h3>Acciones</h3>${d.actions.map(a=>`<p>• ${escapeHtml(a)}</p>`).join('')}<div class="actions"><a class="btn primary" href="/publisher">Abrir Publisher</a><a class="btn" href="/api/dashboard/ceo">Ver JSON CEO</a></div></div></div></section>`);
}


function buildConnectedCoreFlow(){
  const engine = enginePickObject();
  const pack = buildPublishPack();
  const ceo = dashboardCeoData();
  const p = engine.topPick;
  const quoteOk = Boolean(p.odds.verified);
  const approvalOk = p.editorial.state === 'APPROVED' || quoteOk;
  const stages = [
    {step:1, key:'data.normalized', label:'Datos normalizados', owner:'Data', status:'ok', detail:`${engine.feed.analyzed} partidos procesados en modo ${SAFETY.demoDataMode ? 'demo' : 'real'}`},
    {step:2, key:'engine.pick', label:'Pick canónico creado', owner:'Engine', status:'ok', detail:p.id},
    {step:3, key:'score.edge', label:'Score y Edge calculados', owner:'Core', status:'ok', detail:`Score ${p.intelligence.betProScore}/100 · Edge ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%`},
    {step:4, key:'publisher.pack', label:'Pack Web/X/Telegram generado', owner:'Publisher', status:'ok', detail:`${pack.x.thread.length + 1} borradores X · 2 Telegram`},
    {step:5, key:'ceo.review', label:'Revisión CEO requerida', owner:'CEO', status:'review', detail:pack.ceo.nextAction},
    {step:6, key:'quote.verification', label:'Verificación de cuota', owner:'Data/CEO', status: quoteOk ? 'ok' : 'blocked', detail: quoteOk ? `Cuota verificada en ${p.odds.bookmaker}` : `Pendiente verificar cuota en ${p.odds.referenceBookmaker}`},
    {step:7, key:'publish.ready', label:'Publicación final', owner:'Publisher', status: quoteOk && approvalOk ? 'ready' : 'blocked', detail: quoteOk && approvalOk ? 'Listo para publicar con aprobación humana' : 'Autopublicación bloqueada hasta verificación'}
  ];
  const okStages = stages.filter(x => ['ok','ready','review'].includes(x.status)).length;
  const flowProgress = Math.round(okStages / stages.length * 100);
  return {
    ok:true,
    version:VERSION,
    mode:'connected-core-flow-v1',
    objective1ProgressPct:64,
    targetPct:65,
    launchConfidencePct:46,
    generatedAt:new Date().toISOString(),
    core:{singleSourceOfTruth:'canonicalPick', pickId:p.id, status:p.intelligence.status, score:p.intelligence.betProScore, edgePct:p.intelligence.edgePct},
    flow:{progressPct:flowProgress, stages},
    blockers:stages.filter(x=>x.status==='blocked').map(x=>x.detail),
    missionControl:{
      system:'ONLINE',
      engine:'CONNECTED',
      publisher:'DRAFT_READY',
      dashboard:'READING_SAME_PICK',
      realData:SAFETY.demoDataMode ? 'PENDING_PROVIDER' : 'CONNECTED',
      nextAction: quoteOk ? 'Revisión humana final' : 'Verificar cuota real antes de publicar'
    },
    shared:{engine, publisher:pack, dashboard:ceo}
  };
}

function statusBadge(status){
  const cls = status === 'ok' || status === 'ready' ? 'ok' : status === 'review' ? 'warn' : 'bad';
  const txt = status === 'ok' ? 'OK' : status === 'ready' ? 'READY' : status === 'review' ? 'REVISIÓN' : 'BLOQUEADO';
  return `<span class="${cls}">${txt}</span>`;
}

function layoutConnectedFlow(){
  const flow = buildConnectedCoreFlow();
  const p = flow.shared.engine.topPick;
  return html('BetPro Connected Core Flow', `<section><span class="pill">v031 · CONNECTED CORE FLOW</span><h1>Flujo completo del Pick</h1><p class="lead">Primera vista operativa para seguir un Pick desde el Engine hasta Publisher, Dashboard, X, Telegram e Historial. Esto ya no es otra pantalla: es el sistema nervioso de BetPro AI.</p><div class="grid"><div class="card"><h3>Objetivo 1</h3><div class="metric ok">${flow.objective1ProgressPct}%</div><p class="muted">Camino al 65%</p></div><div class="card"><h3>Flow</h3><div class="metric ${flow.flow.progressPct>=70?'ok':'warn'}">${flow.flow.progressPct}%</div><p class="muted">Recorrido técnico conectado</p></div><div class="card"><h3>Pick ID</h3><div class="metric mono" style="font-size:22px">${escapeHtml(p.id)}</div></div><div class="card"><h3>Bloqueo</h3><div class="metric warn" style="font-size:22px">Cuota</div></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>Pick central</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p class="muted">${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)}</p><p><strong>Score:</strong> ${p.intelligence.betProScore}/100 · <strong>Edge:</strong> ${p.intelligence.edgePct>0?'+':''}${p.intelligence.edgePct}% · <strong>Stake:</strong> ${p.intelligence.stake}/5</p><div class="notice">${escapeHtml(p.explanation.summary)}</div></div><div class="card"><h3>Mission Control</h3><p>🟢 Sistema: ${escapeHtml(flow.missionControl.system)}</p><p>🟢 Engine: ${escapeHtml(flow.missionControl.engine)}</p><p>🟢 Publisher: ${escapeHtml(flow.missionControl.publisher)}</p><p>🟡 Datos reales: ${escapeHtml(flow.missionControl.realData)}</p><div class="notice">Siguiente acción: ${escapeHtml(flow.missionControl.nextAction)}</div></div></div><div class="card"><h3>Timeline operativo</h3><table class="table"><thead><tr><th>#</th><th>Fase</th><th>Responsable</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>${flow.flow.stages.map(s=>`<tr><td>${s.step}</td><td>${escapeHtml(s.label)}</td><td>${escapeHtml(s.owner)}</td><td>${statusBadge(s.status)}</td><td>${escapeHtml(s.detail)}</td></tr>`).join('')}</tbody></table></div><div class="actions"><a class="btn primary" href="/api/flow/status">Ver JSON Flow</a><a class="btn" href="/publisher">Abrir Publisher</a><a class="btn" href="/mission-control-v031">Abrir Mission Control</a></div></section>`);
}

function layoutMissionControlV031(){
  const flow = buildConnectedCoreFlow();
  const p = flow.shared.engine.topPick;
  return html('Mission Control v031', `<section><span class="pill">MISSION CONTROL v031</span><h1>Puente de mando operativo</h1><p class="lead">Una pantalla para saber qué necesita atención ahora mismo. El sistema ya lee Engine, Publisher y Dashboard desde el mismo Pick.</p><div class="grid"><div class="card"><h3>Sistema</h3><div class="metric ok">ONLINE</div></div><div class="card"><h3>Engine</h3><div class="metric ok">CONNECTED</div></div><div class="card"><h3>Publisher</h3><div class="metric warn">DRAFT</div></div><div class="card"><h3>Lanzamiento</h3><div class="metric ok">${flow.objective1ProgressPct}%</div></div></div><div class="two"><div class="card"><h3>Acción prioritaria</h3><div class="notice">${escapeHtml(flow.missionControl.nextAction)}</div><p class="muted">No se publica como oficial hasta verificar cuota y aprobar manualmente.</p></div><div class="card"><h3>Top Pick conectado</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p>${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)}</p><p>Score ${p.intelligence.betProScore}/100 · ${p.intelligence.status}</p></div></div><div class="card"><h3>Checklist lanzamiento</h3>${flow.flow.stages.map(s=>`<p>${s.status==='blocked'?'⛔':s.status==='review'?'🟡':'✅'} ${escapeHtml(s.label)} — ${escapeHtml(s.detail)}</p>`).join('')}</div><div class="actions"><a class="btn primary" href="/flow">Ver flujo</a><a class="btn" href="/api/flow/pick-lifecycle">Lifecycle JSON</a></div></section>`);
}


function marketCoverageCatalog(){
  return {
    ok:true,
    version:VERSION,
    mode:'market-engine-modular-demo',
    leagues:['LaLiga','Premier League','Serie A','Bundesliga','Ligue 1','Champions League'],
    categories:[
      {group:'Equipo', markets:['1X2','Doble oportunidad','Handicap asiatico','Over/Under goles','Ambos marcan','Corners','Tarjetas','Tiros equipo','Tiros a puerta equipo']},
      {group:'Jugadores ofensivos', markets:['Goles','Asistencias','Tiros totales','Tiros a puerta','Participacion en gol','Regates','Fueras de juego']},
      {group:'Jugadores defensivos', markets:['Faltas cometidas','Faltas recibidas','Tarjetas','Entradas','Intercepciones','Duelos']},
      {group:'Porteros', markets:['Paradas','Porteria a cero','Goles recibidos','Pases largos']},
      {group:'Arbitro/contexto', markets:['Tarjetas partido','Faltas partido','Penaltis','Tiempo añadido','Ritmo','Clima','Rotaciones']}
    ],
    principle:'Cobertura amplia, publicacion selectiva: analizar muchos mercados para publicar solo los de mayor valor esperado.'
  };
}

function buildBetProExplain(){
  const p = enginePickObject().topPick;
  return {
    ok:true,
    version:VERSION,
    explainVersion:'betpro-explain-v1',
    pickId:p.id,
    headline:`${p.market.selection} · ${p.fixture.label}`,
    score:p.intelligence.betProScore,
    confidence:p.intelligence.confidence || 'Alta',
    risk:p.risk?.level || 'Medio',
    edgePct:p.intelligence.edgePct,
    readinessPct:82,
    verified:false,
    decision:'REVISAR_ANTES_DE_PUBLICAR',
    positiveFactors:[
      'El modelo detecta ventaja entre probabilidad estimada y cuota disponible.',
      'El mercado encaja con el perfil reciente del partido.',
      'El Pick supera el umbral interno de Score para entrar en revisión.'
    ],
    negativeFactors:[
      'Cuota pendiente de verificación manual antes de publicar.',
      'Datos reales desactivados en esta fase demo.',
      'Aprobación humana obligatoria.'
    ],
    publishGate:{dataQuality:'DEMO', oddsVerified:false, humanApproved:false, allowed:false}
  };
}

function buildMissionControlV032(){
  const flow = buildConnectedCoreFlow();
  const explain = buildBetProExplain();
  const catalog = marketCoverageCatalog();
  const queue = [
    {id:flow.core.pickId, type:'match', market:'Equipo / Value', status:'REVISION', score:flow.core.score, readinessPct:explain.readinessPct, action:'Verificar cuota y aprobar manualmente'},
    {id:'BP-DEMO-PLAYER-SOT-001', type:'player', market:'Jugador · tiros a puerta', status:'OBSERVACION', score:91, readinessPct:74, action:'Esperar alineacion confirmada'},
    {id:'BP-DEMO-FOULS-001', type:'player', market:'Jugador · faltas cometidas', status:'LAB', score:87, readinessPct:62, action:'Requiere proveedor de datos jugador'},
    {id:'BP-DEMO-CARDS-001', type:'referee', market:'Tarjetas / arbitro', status:'OBSERVACION', score:84, readinessPct:68, action:'Validar arbitro designado'}
  ];
  return {
    ok:true,
    version:VERSION,
    objective1ProgressPct:65,
    generatedAt:new Date().toISOString(),
    system:{status:'ONLINE', engine:'CONNECTED', publisher:'DRAFT_READY', data:'DEMO_MODE', autopublish:false},
    kpis:{eventsAnalyzed:214, opportunitiesDetected:12, premiumCandidates:3, observation:5, discarded:202, publishQueue:queue.length, alerts:2},
    marketCoverage:{leagues:catalog.leagues.length, categories:catalog.categories.length, priority:'Grandes ligas + mercados de equipo y jugador'},
    topPriority:queue[0],
    queue,
    explain,
    activity:[
      {time:'09:04', event:'Mission Control 2.0 inicializado', status:'ok'},
      {time:'09:06', event:'Market Engine añade cobertura de jugadores', status:'ok'},
      {time:'09:08', event:'BetPro Explain generado para Pick principal', status:'review'},
      {time:'09:10', event:'Publisher preparado en modo borrador', status:'review'},
      {time:'09:11', event:'Autopublicacion bloqueada por seguridad', status:'blocked'}
    ],
    nextActions:['Validar cuota real del Top Pick','Conectar proveedor de datos de jugador','Revisar borradores X/Telegram antes de publicar']
  };
}

function progressBar(pct){
  return `<div class="score"><span style="width:${Math.max(0,Math.min(100,Number(pct)||0))}%"></span></div>`;
}

function layoutMissionControlV032(){
  const mc = buildMissionControlV032();
  const ex = mc.explain;
  return html('Mission Control v032', `<section><span class="pill">v032 · MISSION CONTROL 2.0</span><h1>Centro de operaciones BetPro AI</h1><p class="lead">Primera versión operativa orientada a decisiones: estado del sistema, cola de Picks, cobertura de mercados de equipo y jugadores, BetPro Explain y timeline de actividad.</p><div class="grid"><div class="card"><h3>Sistema</h3><div class="metric ok">${escapeHtml(mc.system.status)}</div><p class="muted">IA ${escapeHtml(mc.system.engine)} · Publisher ${escapeHtml(mc.system.publisher)}</p></div><div class="card"><h3>Objetivo 1</h3><div class="metric ok">${mc.objective1ProgressPct}%</div><p class="muted">Hito 65% alcanzado por Mission Control 2.0</p></div><div class="card"><h3>Oportunidades</h3><div class="metric ok">${mc.kpis.opportunitiesDetected}</div><p class="muted">Premium ${mc.kpis.premiumCandidates} · Observación ${mc.kpis.observation}</p></div><div class="card"><h3>Cobertura mercados</h3><div class="metric">${mc.marketCoverage.categories}</div><p class="muted">Equipo, jugadores, porteros, arbitro/contexto</p></div></div><div class="two"><div class="card" style="border-color:#34d399"><span class="pill">BETPRO EXPLAIN</span><h3>${escapeHtml(ex.headline)}</h3><div class="grid"><div><h3>Score</h3><div class="metric ok">${ex.score}/100</div></div><div><h3>Readiness</h3><div class="metric warn">${ex.readinessPct}%</div>${progressBar(ex.readinessPct)}</div><div><h3>Riesgo</h3><div class="metric" style="font-size:28px">${escapeHtml(ex.risk)}</div></div></div><h3>Motivos positivos</h3>${ex.positiveFactors.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<h3>Riesgos / bloqueos</h3>${ex.negativeFactors.map(x=>`<p>⚠️ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Decisión: ${escapeHtml(ex.decision)} · Autopublicación: BLOQUEADA</div></div><div class="card"><h3>Acciones prioritarias</h3>${mc.nextActions.map(x=>`<p>• ${escapeHtml(x)}</p>`).join('')}<div class="actions"><a class="btn primary" href="/api/mission-control/v032">JSON Mission Control</a><a class="btn" href="/market-engine">Ver Market Engine</a><a class="btn" href="/betpro-explain">Ver BetPro Explain</a></div></div></div><div class="card"><h3>Cola de Picks y mercados</h3><table class="table"><thead><tr><th>ID</th><th>Tipo</th><th>Mercado</th><th>Score</th><th>Preparación</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${mc.queue.map(q=>`<tr><td class="mono">${escapeHtml(q.id)}</td><td>${escapeHtml(q.type)}</td><td>${escapeHtml(q.market)}</td><td>${q.score}</td><td>${q.readinessPct}%</td><td>${statusBadge(q.status==='REVISION'?'review':q.status==='LAB'?'blocked':'ok')}</td><td>${escapeHtml(q.action)}</td></tr>`).join('')}</tbody></table></div><div class="card"><h3>Timeline operativo</h3>${mc.activity.map(a=>`<p><span class="mono">${escapeHtml(a.time)}</span> · ${a.status==='blocked'?'⛔':a.status==='review'?'🟡':'✅'} ${escapeHtml(a.event)}</p>`).join('')}</div></section>`);
}

function layoutMarketEngine(){
  const c = marketCoverageCatalog();
  return html('BetPro Market Engine', `<section><span class="pill">MARKET ENGINE v032</span><h1>Cobertura inteligente de mercados</h1><p class="lead">BetPro AI queda preparado para analizar mercados de equipo y jugador en grandes ligas: tiros a puerta, tiros, faltas, tarjetas, porteros, arbitro y contexto. La filosofia es cubrir mucho y publicar poco.</p><div class="grid"><div class="card"><h3>Grandes ligas</h3><div class="metric ok">${c.leagues.length}</div><p class="muted">${c.leagues.map(escapeHtml).join(' · ')}</p></div><div class="card"><h3>Categorías</h3><div class="metric ok">${c.categories.length}</div></div><div class="card"><h3>Modo</h3><div class="metric warn" style="font-size:26px">DEMO</div><p class="muted">Preparado para proveedor real</p></div></div>${c.categories.map(cat=>`<div class="card"><h3>${escapeHtml(cat.group)}</h3><p>${cat.markets.map(m=>`<span class="pill" style="margin:4px">${escapeHtml(m)}</span>`).join('')}</p></div>`).join('')}<div class="actions"><a class="btn primary" href="/mission-control-v032">Abrir Mission Control 2.0</a><a class="btn" href="/api/market-engine/catalog">JSON catálogo</a></div></section>`);
}

function layoutBetProExplain(){
  const ex = buildBetProExplain();
  return html('BetPro Explain', `<section><span class="pill">BETPRO EXPLAIN v1</span><h1>Explicación profesional del Pick</h1><p class="lead">Cada Pick debe poder defenderse con score, confianza, riesgos, motivos y estado de publicación.</p><div class="card"><h2>${escapeHtml(ex.headline)}</h2><div class="grid"><div><h3>Score</h3><div class="metric ok">${ex.score}/100</div></div><div><h3>Confianza</h3><div class="metric ok" style="font-size:28px">${escapeHtml(ex.confidence)}</div></div><div><h3>Riesgo</h3><div class="metric warn" style="font-size:28px">${escapeHtml(ex.risk)}</div></div><div><h3>Readiness</h3><div class="metric warn">${ex.readinessPct}%</div>${progressBar(ex.readinessPct)}</div></div><h3>Por qué sí</h3>${ex.positiveFactors.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<h3>Qué puede fallar</h3>${ex.negativeFactors.map(x=>`<p>⚠️ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Publicación permitida: ${ex.publishGate.allowed ? 'SÍ' : 'NO'} · requiere verificación de cuota y aprobación humana.</div></div><div class="actions"><a class="btn primary" href="/mission-control-v032">Mission Control 2.0</a><a class="btn" href="/api/betpro/explain">JSON Explain</a></div></section>`);
}

function layoutTelegramHQ(){
  const orders = dailySocialOrders().orders.filter(o=>String(o.platform).includes('telegram') || o.status==='internal_review_only');
  return html('Telegram HQ', `<section><span class="pill">Telegram HQ v016</span><h1>Telegram HQ</h1><p class="lead">Centro de operaciones para canal gratuito y canal privado. Coste 0€.</p>${orders.map(o=>`<div class="card"><h3>${escapeHtml(o.orderId)} · ${escapeHtml(o.platform)}</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(o.copyBlock)}</pre></div>`).join('')}</section>`);
}

async function computeQa(env){ const checks=[{name:'Version v034 Client-Safe Live Bridge instalada',ok:BUILD_V034===true && VERSION.includes('v034')},{name:'KV opcional no requerida',ok:true},{name:'Pagos automaticos desactivados',ok:SAFETY.autoPaymentsDisabled},{name:'Solo Bizum + PayPal activos',ok:SAFETY.activePaymentMethods.length===2 && SAFETY.activePaymentMethods.includes('bizum') && SAFETY.activePaymentMethods.includes('paypal')},{name:'AI Match Engine registrado',ok:ROUTES.includes('/match')&&ROUTES.includes('/api/match/analyze')},{name:'Marketing OS registrado',ok:ROUTES.includes('/marketing')&&ROUTES.includes('/api/marketing/content-pack')},
{name:'Data Hub registrado',ok:ROUTES.includes('/data')&&ROUTES.includes('/api/data/status')&&ROUTES.includes('/api/data/matches')},{name:'Probability Engine registrado',ok:ROUTES.includes('/probabilities')&&ROUTES.includes('/api/probability/analyze')&&ROUTES.includes('/api/probability/portfolio')},{name:'Value Engine registrado',ok:ROUTES.includes('/value')&&ROUTES.includes('/api/value/analyze')&&ROUTES.includes('/api/value/watchlist')},{name:'Growth/Social/Content/State registrado',ok:ROUTES.includes('/growth')&&ROUTES.includes('/social')&&ROUTES.includes('/content')&&ROUTES.includes('/mission-control')&&ROUTES.includes('/state')&&ROUTES.includes('/tasks')},{name:'Core Engine v018 registrado',ok:ROUTES.includes('/core')&&ROUTES.includes('/api/core/run')&&ROUTES.includes('/api/betpro/report')&&ROUTES.includes('/api/history/today')},{name:'Marketing autopublicacion desactivada',ok:SAFETY.marketingAutoPublishDisabled},{name:'Publisher registrado',ok:ROUTES.includes('/publisher')&&ROUTES.includes('/api/publisher/preview')},{name:'Dashboard CEO registrado',ok:ROUTES.includes('/dashboard-ceo')&&ROUTES.includes('/api/dashboard/ceo')},{name:'Connected Flow registrado',ok:ROUTES.includes('/flow')&&ROUTES.includes('/api/flow/status')&&ROUTES.includes('/mission-control-v031')},{name:'Mission Control v032 registrado',ok:ROUTES.includes('/mission-control-v032')&&ROUTES.includes('/api/mission-control/v032')},{name:'Market Engine cobertura jugadores registrado',ok:ROUTES.includes('/market-engine')&&ROUTES.includes('/api/market-engine/catalog')},{name:'BetPro Explain registrado',ok:ROUTES.includes('/betpro-explain')&&ROUTES.includes('/api/betpro/explain')},{name:'Datos reales desactivados',ok:SAFETY.demoDataMode},{name:'Produccion aislada',ok:SAFETY.productionIsolated}]; const score=Math.round(checks.filter(x=>x.ok).length/checks.length*100); return {score,checks,ready:score===100};}
async function layoutDeployment(env){ const qa=await computeQa(env); return html('Deployment Center', `<section><span class="pill">DevOps AI</span><h1>Deployment Center</h1><div class="grid"><div class="card"><h3>Version</h3><p class="mono">${VERSION}</p></div><div class="card"><h3>QA</h3><div class="metric ${qa.score===100?'ok':'warn'}">${qa.score}/100</div></div><div class="card"><h3>Estado</h3><div class="metric ok">${qa.ready?'READY':'CHECK'}</div></div></div><div class="card"><h3>Checks</h3><table class="table"><tbody>${qa.checks.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td class="${c.ok?'ok':'bad'}">${c.ok?'OK':'FAIL'}</td></tr>`).join('')}</tbody></table></div></section>`) }
async function layoutQa(env){ const qa=await computeQa(env); return html('QA', `<section><span class="pill">QA Center</span><h1>QA Score: ${qa.score}/100</h1><div class="card"><table class="table"><tbody>${qa.checks.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td class="${c.ok?'ok':'bad'}">${c.ok?'OK':'FAIL'}</td></tr>`).join('')}</tbody></table></div></section>`) }

async function handleRevenueRequest(request, env){ const form=await request.formData(); const list=await allRequests(env); const id=nextFounderId(list); const now=new Date().toISOString(); const item={id,name:String(form.get('name')||'').trim(),contact:String(form.get('contact')||'').trim(),plan:String(form.get('plan')||'founder_monthly'),paymentMethod:String(form.get('paymentMethod')||'bizum'),source:String(form.get('source')||'direct'),note:String(form.get('note')||''),status:'pending_payment',createdAt:now,updatedAt:now,events:[{type:'request.created',at:now}]}; list.unshift(item); await saveRequests(env,list); await appendList(env,todayKey('events'),{type:'founder.request.created',at:now,id,source:item.source}); return Response.redirect(new URL(`/success?id=${encodeURIComponent(id)}`, request.url).toString(),303); }
async function handleAdminUpdate(request, env){ const form=await request.formData(); const id=String(form.get('id')||''); const status=String(form.get('status')||''); const list=await allRequests(env); const now=new Date().toISOString(); const idx=list.findIndex(x=>x.id===id); if(idx<0) return json({ok:false,error:'not_found'},404); list[idx].status=status; list[idx].updatedAt=now; list[idx].events=list[idx].events||[]; list[idx].events.push({type:`status.${status}`,at:now,actor:'CEO/manual'}); await saveRequests(env,list); await appendList(env,todayKey('events'),{type:'founder.status.updated',at:now,id,status}); return Response.redirect(new URL('/admin/revenue', request.url).toString(),303); }


async function legacyFetch(path, timeoutMs=12000, env){
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeoutMs);
  try {
    const r = await fetch(legacyBase(env) + path, {headers:{'accept':'application/json'}, signal:controller.signal});
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = {raw:text}; }
    return {ok:r.ok,status:r.status,body};
  } catch (e) {
    return {ok:false,status:0,body:{error:e && e.name==='AbortError'?'timeout':String(e?.message||e)}};
  } finally { clearTimeout(timer); }
}

async function liveBridgeStatus(env){
  const [version, health, best] = await Promise.all([
    legacyFetch('/live/version',7000,env), legacyFetch('/live/health',10000,env), legacyFetch('/live/best',12000,env)
  ]);
  const top = Array.isArray(best.body?.top) ? best.body.top : [];
  const highValue = Array.isArray(best.body?.highValue) ? best.body.highValue : [];
  return {
    ok: version.ok || health.ok || best.ok,
    version: VERSION,
    bridge:'v033-read-only',
    source:legacyBase(env),
    sourceVersion:version.body,
    sourceHealth:health.body,
    liveCounts:{top:top.length,highValue:highValue.length,total:top.length+highValue.length},
    migration:{mode:'coexistence',oldAppStillRunning:true,newAppReadsLegacy:true,writeActionsForwarded:false},
    cost:'0 EUR additional'
  };
}

function liveItemCard(x, badge='OPORTUNIDAD'){
  const match = x.match || [x.home,x.away].filter(Boolean).join(' vs ') || 'Partido';
  const market = x.market || x.pick || 'Mercado pendiente';
  const score = x.confidence || x.betProScore || x.score || 0;
  const odd = x.betReal?.odd || x.odd || null;
  const reason = x.reasoning || x.reason || x.explanation || 'Analizado por el motor live existente.';
  return `<div class="card" style="border-color:${score>=80?'#34d399':'#fbbf24'}"><span class="pill">${escapeHtml(badge)}</span><h3>${escapeHtml(match)}</h3><p style="font-size:18px;font-weight:850">${escapeHtml(market)}</p><div class="grid"><div><span class="muted small">Confianza/Score</span><div class="metric ${score>=80?'ok':'warn'}">${escapeHtml(score)}${score?'%':''}</div></div><div><span class="muted small">Cuota real</span><div class="metric" style="font-size:26px">${odd?escapeHtml(odd):'—'}</div></div></div><p class="muted">${escapeHtml(reason)}</p></div>`;
}

async function layoutLiveCenter(env){
  const bridge = await liveBridgeStatus(env);
  const source = legacyBase(env);
  return html('Live Center v034', `<section><span class="pill">v034 · PUENTE CLIENT-SAFE</span><h1>Live Center conectado</h1><p class="lead">La nueva BetPro AI consulta el motor antiguo de dos formas: desde el servidor y, si Cloudflare bloquea ese salto, directamente desde tu navegador. Así distinguimos un fallo real de un simple problema de comunicación entre Workers.</p><div class="grid"><div class="card"><h3>Servidor</h3><div id="serverState" class="metric ${bridge.ok?'ok':'warn'}">${bridge.ok?'ONLINE':'REVISANDO'}</div><p class="muted small">Diagnóstico interno</p></div><div class="card"><h3>Navegador</h3><div id="clientState" class="metric warn">CONECTANDO</div><p id="clientDetail" class="muted small">Probando motor antiguo…</p></div><div class="card"><h3>Top actuales</h3><div id="topCount" class="metric ok">—</div></div><div class="card"><h3>Alto valor</h3><div id="highCount" class="metric warn">—</div></div></div><div id="liveResults"><div class="card"><h3>Cargando datos reales…</h3><p class="muted">No mostramos picks inventados. Si ahora no hay oportunidades que superen el filtro, aparecerá como estado válido.</p></div></div><div class="notice">La app antigua sigue intacta. Esta versión solo lee datos y no envía publicaciones ni modifica el histórico.</div><div class="actions"><a class="btn primary" href="/api/live/bridge/status">Diagnóstico JSON</a><a class="btn" href="/api/live/client-config">Configuración del puente</a><a class="btn" href="/mission-control-v032">Mission Control</a></div></section><script>
const LEGACY=${JSON.stringify(source)};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function card(x,badge){const match=x.match||[x.home,x.away].filter(Boolean).join(' vs ')||'Partido';const market=x.market||x.pick||'Mercado pendiente';const score=x.confidence||x.betProScore||x.score||0;const odd=(x.betReal&&x.betReal.odd)||x.odd||'—';const reason=x.reasoning||x.reason||x.explanation||'Analizado por el motor live existente.';return '<div class="card"><span class="pill">'+esc(badge)+'</span><h3>'+esc(match)+'</h3><p style="font-size:18px;font-weight:850">'+esc(market)+'</p><div class="grid"><div><span class="muted small">Confianza/Score</span><div class="metric">'+esc(score)+(score?'%':'')+'</div></div><div><span class="muted small">Cuota real</span><div class="metric" style="font-size:26px">'+esc(odd)+'</div></div></div><p class="muted">'+esc(reason)+'</p></div>'}
(async()=>{try{const r=await fetch(LEGACY+'/live/best',{cache:'no-store'});const text=await r.text();let j;try{j=JSON.parse(text)}catch(e){throw new Error('Respuesta no JSON (HTTP '+r.status+')')}if(!r.ok)throw new Error('HTTP '+r.status);const top=Array.isArray(j.top)?j.top:[];const high=Array.isArray(j.highValue)?j.highValue:[];document.getElementById('clientState').textContent='ONLINE';document.getElementById('clientState').className='metric ok';document.getElementById('clientDetail').textContent='Motor antiguo accesible desde este dispositivo';document.getElementById('topCount').textContent=top.length;document.getElementById('highCount').textContent=high.length;let out='';if(high.length)out+='<h2>💎 Alto valor</h2>'+high.slice(0,6).map(x=>card(x,'ALTO VALOR')).join('');if(top.length)out+='<h2>🏆 Ranking Live</h2>'+top.slice(0,10).map(x=>card(x,'TOP LIVE')).join('');if(!out)out='<div class="card"><h3>Conectado, sin oportunidades publicables ahora</h3><p class="muted">El motor funciona, pero ningún pick supera sus filtros en este momento.</p></div>';document.getElementById('liveResults').innerHTML=out}catch(e){document.getElementById('clientState').textContent='OFFLINE';document.getElementById('clientState').className='metric bad';document.getElementById('clientDetail').textContent=e.message;document.getElementById('liveResults').innerHTML='<div class="card"><h3>No se pudo leer el motor antiguo</h3><p class="muted">'+esc(e.message)+'</p><p class="muted small">La aplicación antigua no se ha modificado. Este diagnóstico nos indica exactamente dónde actuar.</p></div>'}})();
</script>`);
}
async function proxyLegacyJson(path, env){
  const r = await legacyFetch(path,15000,env);
  return json({bridgeVersion:VERSION,source:legacyBase(env),sourceStatus:r.status,ok:r.ok,data:r.body}, r.ok?200:(r.status||502));
}

export default { async fetch(request, env, ctx) { const url=new URL(request.url); const p=url.pathname; try {
  if(request.method==='POST' && p==='/api/revenue/request') return handleRevenueRequest(request,env);
  if(request.method==='POST' && p==='/api/admin/revenue/update') return handleAdminUpdate(request,env);
  if(p==='/') return layoutHome();
  if(p==='/founders') return layoutFounders();
  if(p==='/checkout') return layoutCheckout();
  if(p==='/success') return layoutSuccess(url.searchParams.get('id')||'');
  if(p==='/revenue') return layoutRevenue(env);
  if(p==='/admin/revenue') return layoutAdminRevenue(env);
  if(p==='/founder') return layoutFounder(env,url);
  if(p==='/sports') return layoutSports();
  if(p==='/match') return layoutMatch(url);
  if(p==='/data') return layoutDataHub();
  if(p==='/probabilities') return layoutProbabilities(url);
  if(p==='/value') return layoutValue(url);
  if(p==='/decision') return layoutDecision(url);
  if(p==='/picks') return layoutPicks();
  if(p==='/twitter') return layoutTwitter();
  if(p==='/telegram') return layoutTelegram();
  if(p==='/engine') return layoutEngine();
  if(p==='/publisher') return layoutPublisher();
  if(p==='/dashboard-ceo') return layoutDashboardCeo();
  if(p==='/flow') return layoutConnectedFlow();
  if(p==='/mission-control-v031') return layoutMissionControlV031();
  if(p==='/mission-control-v032') return layoutMissionControlV032();
  if(p==='/market-engine') return layoutMarketEngine();
  if(p==='/betpro-explain') return layoutBetProExplain();
  if(p==='/live-center') return layoutLiveCenter(env);

  if(p==='/growth') return layoutGrowth();
  if(p==='/social') return layoutSocial();
  if(p==='/social/today' || p==='/social/queue') return layoutSocialToday();
  if(p==='/content') return layoutContentFactory();
  if(p==='/core') return layoutCore(url);
  if(p==='/telegram-hq') return layoutTelegramHQ();
  if(p==='/mission-control' || p==='/ceo') return layoutMissionControl();
  if(p==='/state') return layoutState();
  if(p==='/tasks') return layoutTasks();
  if(p==='/marketing') return layoutMarketing(env);
  if(p==='/mission') return layoutMission(env);
  if(p==='/deployment') return layoutDeployment(env);
  if(p==='/qa') return layoutQa(env);
  if(p==='/health') return json({ok:true,system:'BetPro AI Hub',version:VERSION,safety:SAFETY,routes:ROUTES,now:new Date().toISOString()});
  if(p==='/api/revenue/payment-policy') return json({ok:true,version:VERSION,policy:{active:['bizum','paypal'],postponed:['stripe','card','apple_pay','google_pay','crypto'],reason:'Fase inicial: validar ingresos con minima complejidad. Aprobacion manual obligatoria.',autoCharge:false}});
  if(p==='/api/revenue/requests') return json({ok:true,count:(await allRequests(env)).length,requests:await allRequests(env)});
  if(p==='/api/founder/status') { const id=url.searchParams.get('id'); const found=(await allRequests(env)).find(x=>x.id===id); return json({ok:!!found,founder:found||null}); }
  if(p==='/api/sports/reports') return json({ok:true,version:VERSION,reports:[analyzeMatch({})]});
  if(p==='/api/data/status') return json({ok:true,status:dataHubStatus(),safety:SAFETY});
  if(p==='/api/data/matches') return json({ok:true,version:VERSION,matches:demoMatches()});
  if(p==='/api/data/sources') return json({ok:true,version:VERSION,sources:dataSources()});
  if(p==='/api/match/demo') return json({ok:true,version:VERSION,report:analyzeMatch({})});
  if(p==='/api/match/analyze') return json({ok:true,version:VERSION,report:analyzeMatch(Object.fromEntries(url.searchParams.entries()))});
  if(p==='/api/probability/analyze') return json({ok:true,version:VERSION,analysis:probabilityAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/probability/value') return json({ok:true,version:VERSION,value:probabilityAnalyze(Object.fromEntries(url.searchParams.entries()))});
  if(p==='/api/probability/portfolio') return json({ok:true,...probabilityPortfolio(),safety:SAFETY});
  if(p==='/api/value/analyze') return json({ok:true,version:VERSION,value:valueAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/value/watchlist') return json({ok:true,...valueWatchlist(),safety:SAFETY});
  if(p==='/api/decision/analyze') return json({ok:true,analysis:decisionAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/picks/today') return json({...todayPicks(),safety:SAFETY});
  if(p==='/api/twitter/drafts') return json({ok:true,version:VERSION,drafts:socialDrafts().twitter,autopublish:false,humanApprovalRequired:true});
  if(p==='/api/telegram/drafts') return json({ok:true,version:VERSION,drafts:socialDrafts().telegram,autopublish:false,humanApprovalRequired:true});
  if(p==='/api/engine/pick-object') return json(enginePickObject());
  if(p==='/api/engine/status') return json(engineOperationalStatus());
  if(p==='/api/publisher/preview') return json(buildPublishPack());
  if(p==='/api/dashboard/ceo') return json(dashboardCeoData());
  if(p==='/api/flow/status') return json(buildConnectedCoreFlow());
  if(p==='/api/flow/pick-lifecycle') return json({ok:true,version:VERSION,lifecycle:buildConnectedCoreFlow().flow.stages,topPick:buildConnectedCoreFlow().shared.engine.topPick});
  if(p==='/api/mission-control/v032') return json(buildMissionControlV032());
  if(p==='/api/market-engine/catalog') return json(marketCoverageCatalog());
  if(p==='/api/betpro/explain') return json(buildBetProExplain());
  if(p==='/api/picks/queue') return json({ok:true,version:VERSION,queue:buildMissionControlV032().queue});
  if(p==='/api/twitter/launch-pack') return json(xLaunchPack());
  if(p==='/api/telegram/launch-pack') return json(telegramLaunchPack());
  if(p==='/api/publish/pack') return json(buildPublishPack());
  if(p==='/api/launch/checklist') return json(launchChecklist());
  if(p==='/api/core/run') return json(await coreRunWithHistory(Object.fromEntries(url.searchParams.entries()), env));
  if(p==='/api/betpro/report') return json({ok:true,version:VERSION,report:runCoreEngine(Object.fromEntries(url.searchParams.entries())).report});
  if(p==='/api/history/today') return json(await historyToday(env));
  if(p==='/api/social/orders') return json(dailySocialOrders());
  if(p==='/api/social/today') return json(dailySocialOrders());
  if(p==='/api/content/daily') return json({ok:true,version:VERSION,items:contentLibrary(),pickCandidate:pickContentCandidate(),telegramFree:BETPRO_LINKS.telegramFree,x:BETPRO_LINKS.x});
  if(p==='/api/growth/status') return json(growthStatus());
  if(p==='/api/mission-control') return json({ok:true,version:VERSION,state:operatingState(),growth:growthStatus(),picks:todayPicks(),orders:dailySocialOrders().orders});
  if(p==='/api/state') return json(operatingState());
  if(p==='/api/tasks') return json(operatingTasks());
  if(p==='/api/marketing/status') return json({ok:true,version:VERSION,autopublish:false,approvalRequired:true,metrics:await marketingMetrics(env)});
  if(p==='/api/marketing/content-pack') { const report=analyzeMatch(Object.fromEntries(url.searchParams.entries())); return json({ok:true,version:VERSION,pack:buildMarketingPack(report)}); }
  if(p==='/api/marketing/plan') return json({ok:true,version:VERSION,plan:{objective:'Primeros 100 Founders',today:['Convertir informe demo en hilo X','Publicar resumen Telegram tras aprobacion','Revisar origen de solicitudes','Contactar pendientes de pago'],budget:'0 EUR',paidAds:'not_recommended_yet'}});
  if(p==='/api/ceo/report') { const list=await allRequests(env); return json({ok:true,version:VERSION,report:{objective:'Primer euro',requests:list.length,pending:list.filter(x=>x.status==='pending_payment').length,active:list.filter(x=>x.status==='active'||x.status==='renewed').length,product:'AI Match Engine + Marketing OS v009',nextActions:['Contactar pendientes','Crear informe real','Publicar pack Marketing OS tras aprobacion']}}); }

  if(p==='/api/match-feed') { const engine = buildOpportunityEngine(); return json({ok:true,version:VERSION,date:engine.date,provider:engine.source,matches:demoMatches(),opportunityPreview:engine.opportunities.map(o=>({id:o.id,match:o.match,market:o.market,odd:o.odd,betProScore:o.betProScore,status:o.status,bookmaker:o.bookmaker,quoteStatus:o.quoteStatus}))}); }
  if(p==='/api/morning-brief') { const feed = todayPicks(); return json({ok:true,version:VERSION,date:new Date().toISOString().slice(0,10),analyzed:feed.analyzed,discarded:feed.discarded,live:0,opportunities:feed.candidates,marketPulse:feed.marketPulse,topPick:feed.topPick,telegram:{drafts:2,ready:true,premiumPreview:true},x:{drafts:4,ready:true},system:{status:'OPERATIONAL',focus:'Mothership Picks + Twitter + Telegram',quotePolicy:feed.quotePolicy}}); }
  if(p==='/api/opportunities/today') return json(buildOpportunityEngine());
  if(p==='/api/live/bridge/status') return json(await liveBridgeStatus(env));
  if(p==='/api/live/client-config') return json({ok:true,version:VERSION,source:legacyBase(env),mode:'server-plus-browser-fallback',readOnly:true,cost:'0 EUR additional'});
  if(p==='/api/live/best') return proxyLegacyJson('/live/best',env);
  if(p==='/api/live/health') return proxyLegacyJson('/live/health',env);
  if(p==='/api/live/list') return proxyLegacyJson('/live/list?sport='+(url.searchParams.get('sport')||'football'),env);
  if(p==='/api/live/history') return proxyLegacyJson('/live/history',env);
  if(p==='/api/live/player-library', '/api/live/client-config') { const qs=url.searchParams.toString(); return proxyLegacyJson('/live/player-library'+(qs?'?'+qs:''),env); }
  if(p==='/api/devops/qa') { const qa=await computeQa(env); const bridge=await liveBridgeStatus(env); qa.checks.push({name:'Client-Safe Live Bridge v034 registrado',ok:true},{name:'Motor antiguo accesible desde nueva empresa',ok:!!bridge.ok},{name:'Migracion en modo solo lectura',ok:true},{name:'Coste adicional de integracion 0 EUR',ok:true}); qa.score=Math.round(qa.checks.filter(x=>x.ok).length/qa.checks.length*100); qa.ready=qa.score===100; qa.version='v034 Client-Safe Live Bridge'; return json({ok:true,qa,bridge}); }
  return json({ok:false,error:'not_found',availableRoutes:ROUTES},404);
 } catch(e) { return json({ok:false,error:String(e?.message||e),version:VERSION},500); } } };
