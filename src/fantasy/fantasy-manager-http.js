import { ENGINE_VERSION, analyzeFantasy, optimizeLineup, analyzeMarket } from './fantasy-manager-engine.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function bodyOf(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

function fantasyHtml() {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>BetPro Fantasy AI</title>
<style>
:root{color-scheme:dark;--bg:#07120d;--panel:#0d1d15;--panel2:#12261b;--text:#f4fff8;--muted:#9cb7a7;--accent:#7bff9f;--accent2:#20d56f;--danger:#ff7b7b;--line:#214332}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#173b27 0,#07120d 42%);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.wrap{max-width:1180px;margin:auto;padding:20px}.hero{display:flex;gap:18px;align-items:flex-end;justify-content:space-between;padding:28px 0 18px}.eyebrow{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--accent);font-weight:800}.hero h1{margin:6px 0;font-size:clamp(32px,6vw,62px);line-height:.92;max-width:720px}.hero p{color:var(--muted);max-width:720px;font-size:16px}.badge{border:1px solid var(--line);border-radius:999px;padding:9px 12px;color:var(--muted);white-space:nowrap}
.grid{display:grid;grid-template-columns:1.05fr .95fr;gap:16px}.card{background:linear-gradient(180deg,rgba(18,38,27,.96),rgba(10,25,17,.96));border:1px solid var(--line);border-radius:20px;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,.18)}h2{margin:0 0 12px;font-size:19px}.fields{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.field label{display:block;font-size:12px;color:var(--muted);margin-bottom:6px}.field input,.field select,textarea{width:100%;background:#08150f;border:1px solid var(--line);color:var(--text);border-radius:12px;padding:11px 12px;font:inherit}.switch{display:flex;align-items:center;gap:8px;height:43px}.switch input{width:auto}textarea{min-height:230px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.45}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.btn{appearance:none;border:0;border-radius:12px;padding:12px 16px;font-weight:800;cursor:pointer}.primary{background:var(--accent);color:#06200f}.secondary{background:#173523;color:var(--text);border:1px solid var(--line)}.status{font-size:13px;color:var(--muted);margin-top:10px}
.metricRow{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-bottom:14px}.metric{background:#08150f;border:1px solid var(--line);border-radius:14px;padding:12px}.metric span{display:block;color:var(--muted);font-size:11px}.metric strong{font-size:23px}.players{display:grid;gap:8px}.player{display:grid;grid-template-columns:42px 1fr auto;gap:10px;align-items:center;background:#0a1811;border:1px solid #193c2a;padding:9px 11px;border-radius:13px}.pos{width:38px;height:38px;border-radius:11px;background:#173523;color:var(--accent);display:grid;place-items:center;font-weight:900;font-size:11px}.player small{display:block;color:var(--muted);margin-top:3px}.score{text-align:right}.score b{display:block;color:var(--accent)}.pill{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:5px 8px;color:var(--muted)}.section{margin-top:16px}.section h3{font-size:14px;margin:0 0 8px;color:#d9f8e4}.marketItem{padding:10px 0;border-bottom:1px solid #183626}.marketItem:last-child{border-bottom:0}.marketItem strong{display:flex;justify-content:space-between;gap:12px}.marketItem p{margin:5px 0 0;color:var(--muted);font-size:12px}.buy{color:var(--accent)}.sell{color:#ffb36b}.warning{color:#ffd36d;font-size:12px;margin:6px 0}.empty{color:var(--muted);padding:18px 0}.footer{color:var(--muted);font-size:12px;padding:18px 2px 28px}
@media(max-width:820px){.hero{align-items:flex-start;flex-direction:column}.grid{grid-template-columns:1fr}.fields{grid-template-columns:1fr 1fr}.metricRow{grid-template-columns:1fr 1fr 1fr}.badge{white-space:normal}}
@media(max-width:520px){.wrap{padding:14px}.card{padding:14px;border-radius:16px}.fields{grid-template-columns:1fr}.metricRow{grid-template-columns:1fr}.hero h1{font-size:42px}.player{grid-template-columns:38px 1fr auto}.pos{width:34px;height:34px}}
</style>
</head>
<body>
<div class="wrap">
<section class="hero"><div><div class="eyebrow">BETPRO · FANTASY INTELLIGENCE</div><h1>Ganar la liga se gestiona.</h1><p>Optimiza once, capitán, banquillo y mercado con una sola decisión. Introduce tu plantilla y los jugadores disponibles; BetPro prioriza puntos esperados, riesgo de minutos y eficiencia económica.</p></div><div class="badge">Motor ${ENGINE_VERSION}</div></section>
<div class="grid">
<section class="card">
<h2>Datos de tu liga</h2>
<div class="fields">
<div class="field"><label>Saldo (M€)</label><input id="balance" type="number" step="0.01" value="8"></div>
<div class="field"><label>Reserva mínima (M€)</label><input id="reserve" type="number" step="0.01" value="0.1"></div>
<div class="field"><label>Modo</label><div class="switch"><input id="premium" type="checkbox"><span>Fantasy Premium</span></div></div>
</div>
<div class="section"><h3>Plantilla · JSON</h3><textarea id="squad"></textarea></div>
<div class="section"><h3>Mercado · JSON</h3><textarea id="market"></textarea></div>
<div class="actions"><button class="btn primary" id="analyze">Optimizar ahora</button><button class="btn secondary" id="example">Cargar ejemplo</button><button class="btn secondary" id="save">Guardar en este iPhone</button></div>
<div id="status" class="status">Los datos quedan en tu navegador salvo cuando pulsas “Optimizar ahora”.</div>
</section>
<section class="card">
<h2>Decisión BetPro</h2>
<div id="output" class="empty">Carga tu plantilla y pulsa “Optimizar ahora”.</div>
</section>
</div>
<div class="footer">BetPro Fantasy AI recomienda decisiones; no ejecuta fichajes ni cambios en cuentas de terceros sin una integración autorizada.</div>
</div>
<script>
const squadEl=document.getElementById('squad'), marketEl=document.getElementById('market'), statusEl=document.getElementById('status'), outputEl=document.getElementById('output');
const exampleSquad=[
{id:'g1',name:'Portero A',position:'GK',avgPoints:5,last5Avg:6,startProbability:.98,marketValue:4.8,priceTrendPct:1},
{id:'g2',name:'Portero B',position:'GK',avgPoints:3,last5Avg:3,startProbability:.75,marketValue:2.2,priceTrendPct:-1},
{id:'d1',name:'Defensa 1',position:'DEF',avgPoints:6,last5Avg:7,startProbability:.98,marketValue:7.2,priceTrendPct:3},
{id:'d2',name:'Defensa 2',position:'DEF',avgPoints:5.4,last5Avg:6,startProbability:.95,marketValue:5.6,priceTrendPct:2},
{id:'d3',name:'Defensa 3',position:'DEF',avgPoints:5,last5Avg:4.5,startProbability:.92,marketValue:4.1,priceTrendPct:0},
{id:'d4',name:'Defensa 4',position:'DEF',avgPoints:4,last5Avg:5,startProbability:.9,marketValue:3.5,priceTrendPct:1},
{id:'d5',name:'Defensa 5',position:'DEF',avgPoints:2,last5Avg:2,startProbability:.45,marketValue:2.8,priceTrendPct:-5,status:'doubt'},
{id:'m1',name:'Medio 1',position:'MID',avgPoints:7,last5Avg:8,startProbability:.99,marketValue:11,priceTrendPct:4},
{id:'m2',name:'Medio 2',position:'MID',avgPoints:6.5,last5Avg:7,startProbability:.96,marketValue:8,priceTrendPct:3},
{id:'m3',name:'Medio 3',position:'MID',avgPoints:5.5,last5Avg:6,startProbability:.9,marketValue:5.5,priceTrendPct:2},
{id:'m4',name:'Medio 4',position:'MID',avgPoints:4.5,last5Avg:4,startProbability:.86,marketValue:4.2,priceTrendPct:-1},
{id:'m5',name:'Medio 5',position:'MID',avgPoints:3,last5Avg:2,startProbability:.62,marketValue:4.9,priceTrendPct:-6},
{id:'f1',name:'Delantero 1',position:'FWD',avgPoints:8,last5Avg:9,startProbability:.99,marketValue:16,priceTrendPct:5},
{id:'f2',name:'Delantero 2',position:'FWD',avgPoints:6,last5Avg:7,startProbability:.94,marketValue:9.8,priceTrendPct:4},
{id:'f3',name:'Delantero 3',position:'FWD',avgPoints:4,last5Avg:3,startProbability:.7,marketValue:7.4,priceTrendPct:-4}
];
const exampleMarket=[
{id:'x1',name:'Defensa Mercado',position:'DEF',avgPoints:6.4,last5Avg:7.2,startProbability:.97,marketValue:5.2,priceTrendPct:5},
{id:'x2',name:'Medio Mercado',position:'MID',avgPoints:7.4,last5Avg:8.1,startProbability:.98,marketValue:8.9,priceTrendPct:6},
{id:'x3',name:'Delantero Mercado',position:'FWD',avgPoints:6.8,last5Avg:7.5,startProbability:.96,marketValue:10.5,priceTrendPct:4}
];
function loadExample(){squadEl.value=JSON.stringify(exampleSquad,null,2);marketEl.value=JSON.stringify(exampleMarket,null,2)}
function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]))}
function playerRow(p,captain){return '<div class="player"><div class="pos">'+esc(p.position)+'</div><div><b>'+esc(p.name)+(captain?' · C':'')+'</b><small>Proyección segura '+p.safeExpectedPoints+' · valor '+p.marketValue+' M€</small></div><div class="score"><b>'+p.expectedPoints+'</b><span class="pill">pts</span></div></div>'}
function render(data){const l=data.lineup,m=data.market;if(!l.ok){outputEl.innerHTML='<div class="warning">'+esc(l.message||l.blocker)+'</div>';return}let html='<div class="metricRow"><div class="metric"><span>Formación</span><strong>'+esc(l.formation)+'</strong></div><div class="metric"><span>Puntos esperados</span><strong>'+l.expectedPoints+'</strong></div><div class="metric"><span>Con capitán</span><strong>'+l.projectedTotalWithCaptain+'</strong></div></div>';
html+='<div class="section"><h3>XI recomendado</h3><div class="players">'+l.lineup.map(p=>playerRow(p,l.captain&&p.id===l.captain.id)).join('')+'</div></div>';
if(l.bench&&l.bench.length)html+='<div class="section"><h3>Banquillo</h3><div class="players">'+l.bench.map(p=>playerRow(p,false)).join('')+'</div></div>';
if(l.warnings&&l.warnings.length)html+='<div class="section"><h3>Alertas</h3>'+l.warnings.map(w=>'<div class="warning">⚠ '+esc(w)+'</div>').join('')+'</div>';
html+='<div class="section"><h3>Comprar</h3>'+(m.buy.length?m.buy.slice(0,5).map(p=>'<div class="marketItem"><strong><span class="buy">FICHAR · '+esc(p.name)+'</span><span>máx '+p.maxBid+' M€</span></strong><p>'+esc(p.reason)+' · proy. segura '+p.safeExpectedPoints+'</p></div>').join(''):'<div class="empty">Ninguna compra supera el filtro actual.</div>')+'</div>';
html+='<div class="section"><h3>Vender</h3>'+(m.sell.length?m.sell.slice(0,5).map(p=>'<div class="marketItem"><strong><span class="sell">VENDER · '+esc(p.name)+'</span><span>desde '+p.minimumAsk+' M€</span></strong><p>'+esc(p.reason)+' · proy. segura '+p.safeExpectedPoints+'</p></div>').join(''):'<div class="empty">No hay ventas urgentes.</div>')+'</div>';
outputEl.innerHTML=html}
async function analyze(){let squad,market;try{squad=JSON.parse(squadEl.value||'[]');market=JSON.parse(marketEl.value||'[]')}catch(e){statusEl.textContent='JSON no válido: '+e.message;return}statusEl.textContent='Calculando decisión…';try{const r=await fetch('/api/fantasy/analyze',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({squad,players:squad,market,balance:Number(document.getElementById('balance').value||0),reserve:Number(document.getElementById('reserve').value||0),premium:document.getElementById('premium').checked})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Error');render(data);statusEl.textContent='Decisión actualizada.'}catch(e){statusEl.textContent='No se pudo analizar: '+e.message}}
document.getElementById('example').onclick=()=>{loadExample();statusEl.textContent='Ejemplo cargado.'};document.getElementById('analyze').onclick=analyze;document.getElementById('save').onclick=()=>{localStorage.setItem('betpro-fantasy-squad',squadEl.value);localStorage.setItem('betpro-fantasy-market',marketEl.value);statusEl.textContent='Guardado en este navegador.'};
const savedSquad=localStorage.getItem('betpro-fantasy-squad'),savedMarket=localStorage.getItem('betpro-fantasy-market');if(savedSquad){squadEl.value=savedSquad;marketEl.value=savedMarket||'[]'}else loadExample();
</script>
</body></html>`;
}

async function handleFantasyRequest(request) {
  const url = new URL(request.url);

  if (url.pathname === '/fantasy') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return new Response(fantasyHtml(), { status: 200, headers: HTML_HEADERS });
  }

  if (url.pathname === '/api/fantasy/status') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json({
      ok: true,
      engineVersion: ENGINE_VERSION,
      product: 'BetPro Fantasy AI',
      modes: ['STANDARD', 'PREMIUM'],
      capabilities: ['LINEUP_OPTIMIZER', 'CAPTAIN_SELECTION', 'PREMIUM_BENCH', 'BUY_RECOMMENDATIONS', 'SELL_RECOMMENDATIONS', 'MAX_BID'],
      execution: { thirdPartyAccountWrites: false, reason: 'AUTHORIZED_INTEGRATION_REQUIRED' }
    });
  }

  if (url.pathname === '/api/fantasy/lineup') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(optimizeLineup(await bodyOf(request)));
  }

  if (url.pathname === '/api/fantasy/market') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(analyzeMarket(await bodyOf(request)));
  }

  if (url.pathname === '/api/fantasy/analyze') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(analyzeFantasy(await bodyOf(request)));
  }

  return null;
}

export { fantasyHtml, handleFantasyRequest };
export default handleFantasyRequest;
