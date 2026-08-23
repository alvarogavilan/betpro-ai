import { ENGINE_VERSION, analyzeFantasy, optimizeLineup, analyzeMarket } from './fantasy-manager-engine.js';
import { loginLaligaFantasy, logoutLaligaFantasy, syncFantasyAccount } from './laliga-fantasy-readonly.js';

const PRIVATE_COOKIE = 'betpro_fantasy_private';
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

async function bodyOf(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch { return {}; }
}

function cookieValue(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return '';
}

function sameText(left, right) {
  const a = String(left || ''), b = String(right || '');
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index++) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function accessSecret(env = {}) {
  return String(env.BETPRO_FANTASY_ACCESS_KEY || env.BETPRO_ADMIN_TOKEN || '').trim();
}

async function privateSessionValue(env = {}) {
  const secret = accessSecret(env);
  return secret ? sha256(`betpro-fantasy-private-v1:${secret}`) : '';
}

async function privateAuthorized(request, env = {}) {
  const expected = await privateSessionValue(env);
  const actual = cookieValue(request, PRIVATE_COOKIE);
  return Boolean(expected && actual && sameText(expected, actual));
}

async function privateLogin(request, env = {}) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const secret = accessSecret(env);
  if (!secret) return json({ ok: false, error: 'fantasy_private_access_not_configured' }, 503);
  const body = await bodyOf(request);
  if (!sameText(String(body.accessKey || ''), secret)) return json({ ok: false, error: 'unauthorized' }, 401);
  const session = await privateSessionValue(env);
  return json({ ok: true }, 200, { 'set-cookie': `${PRIVATE_COOKIE}=${session}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Strict` });
}

function privateLogout() {
  return json({ ok: true }, 200, { 'set-cookie': `${PRIVATE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict` });
}

function privateLoginHtml() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BetPro Fantasy · Privado</title><style>body{margin:0;background:#07120d;color:#f4fff8;font-family:system-ui,-apple-system,sans-serif;display:grid;min-height:100vh;place-items:center}.box{width:min(92vw,430px);padding:24px;border:1px solid #214332;border-radius:20px;background:#0d1d15}h1{margin:0 0 8px}p{color:#9cb7a7;line-height:1.5}input,button{width:100%;box-sizing:border-box;padding:13px;border-radius:12px;font:inherit}input{background:#08150f;border:1px solid #214332;color:white;margin:10px 0}button{border:0;background:#7bff9f;color:#06200f;font-weight:800}.msg{min-height:20px;margin-top:10px;color:#ffcc6a}</style></head><body><div class="box"><small>BETPRO · ÁREA PRIVADA</small><h1>Fantasy AI</h1><p>Acceso reservado. La herramienta está aislada de los motores de picks de BetPro.</p><input id="key" type="password" autocomplete="current-password" placeholder="Clave privada"><button id="go">Entrar</button><div id="msg" class="msg"></div></div><script>document.getElementById('go').onclick=async()=>{const msg=document.getElementById('msg');msg.textContent='Comprobando…';const r=await fetch('/api/fantasy/private-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accessKey:document.getElementById('key').value})});if(r.ok)location.reload();else msg.textContent='Acceso no válido.'}</script></body></html>`;
}

function fantasyHtml() {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>BetPro Fantasy AI</title>
<style>
:root{color-scheme:dark;--bg:#07120d;--panel:#0d1d15;--text:#f4fff8;--muted:#9cb7a7;--accent:#7bff9f;--line:#214332;--warn:#ffd36d}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#173b27 0,#07120d 44%);color:var(--text);font-family:Inter,system-ui,-apple-system,sans-serif}.wrap{max-width:1120px;margin:auto;padding:18px}.hero{padding:24px 0 16px}.eyebrow{font-size:12px;letter-spacing:.15em;color:var(--accent);font-weight:900}.hero h1{font-size:clamp(34px,7vw,62px);line-height:.95;margin:7px 0}.hero p{max-width:760px;color:var(--muted);line-height:1.5}.grid{display:grid;grid-template-columns:.9fr 1.1fr;gap:14px}.card{background:linear-gradient(180deg,#12261b,#0b1a12);border:1px solid var(--line);border-radius:19px;padding:16px}.card h2{margin:0 0 12px;font-size:18px}.field{margin:9px 0}.field label{display:block;color:var(--muted);font-size:12px;margin-bottom:5px}input,select,button,textarea{font:inherit}input,select,textarea{width:100%;background:#07140e;color:white;border:1px solid var(--line);border-radius:11px;padding:11px}button{border:0;border-radius:11px;padding:11px 14px;font-weight:850;cursor:pointer}.primary{background:var(--accent);color:#06200f}.secondary{background:#193d29;color:white;border:1px solid var(--line)}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.status{color:var(--muted);font-size:12px;margin-top:9px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}.metric{border:1px solid var(--line);background:#07140e;border-radius:13px;padding:10px}.metric span{display:block;font-size:11px;color:var(--muted)}.metric b{font-size:21px}.player{display:grid;grid-template-columns:40px 1fr auto;gap:9px;align-items:center;border:1px solid #193c2a;background:#08160f;border-radius:12px;padding:8px;margin:7px 0}.pos{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:#193d29;color:var(--accent);font-size:10px;font-weight:900}.player small,.item p{display:block;color:var(--muted);font-size:12px;margin:3px 0 0}.score{color:var(--accent);font-weight:900}.section{margin-top:15px}.section h3{font-size:14px;margin:0 0 7px}.item{padding:10px 0;border-bottom:1px solid #183626}.item strong{display:flex;justify-content:space-between;gap:10px}.buy{color:var(--accent)}.sell{color:#ffb36b}.warn{color:var(--warn);font-size:12px;margin:6px 0}.hidden{display:none}.notice{border:1px dashed #315b43;padding:11px;border-radius:12px;color:var(--muted);font-size:12px;line-height:1.45}.footer{font-size:11px;color:var(--muted);padding:16px 2px 28px}.priority{display:flex;gap:10px;padding:9px 0;border-bottom:1px solid #173523}.n{color:var(--accent);font-weight:900}
@media(max-width:800px){.grid{grid-template-columns:1fr}.metrics{grid-template-columns:1fr 1fr 1fr}}@media(max-width:520px){.metrics{grid-template-columns:1fr}.wrap{padding:13px}}
</style></head><body><div class="wrap"><section class="hero"><div class="eyebrow">BETPRO · FANTASY STANDARD · PRIVADO</div><h1>Tu director deportivo diario.</h1><p>Lee tu liga real y decide qué hacer hoy: mejor XI, ventas para proteger capital, compras para mejorar puntos y oportunidades de revalorización. Sin funciones Premium y sin ejecutar operaciones por ti.</p></section><div class="grid"><section class="card"><h2>1. Conectar LALIGA Fantasy</h2><div id="loginBox"><div class="field"><label>Email de LALIGA Fantasy</label><input id="email" type="email" autocomplete="username"></div><div class="field"><label>Contraseña</label><input id="password" type="password" autocomplete="current-password"></div><button class="primary" id="connect">Conectar en modo lectura</button><div class="status">La contraseña se usa solo para iniciar sesión y no se guarda. Si tu acceso es Google/Apple, este método puede no ser compatible.</div></div><div id="leagueBox" class="hidden"><div class="field"><label>Tu liga</label><select id="league"></select></div><div class="actions"><button class="primary" id="sync">Analizar mi equipo ahora</button><button class="secondary" id="disconnect">Desconectar LALIGA</button></div></div><div id="connectStatus" class="status"></div><div class="section"><h3>Seguridad</h3><div class="notice">Solo lectura: plantilla, saldo, mercado, alineación y jornada. Comprar, vender, clausular o cambiar el XI están bloqueados en esta versión.</div></div><div class="actions"><button class="secondary" id="exit">Cerrar área privada</button></div></section><section class="card"><h2>2. Plan de hoy</h2><div id="output" class="notice">Conecta tu cuenta y selecciona tu liga. La primera lectura crea el punto inicial del histórico de precios; cada día el sistema aprenderá mejor las tendencias.</div></section></div><div class="footer">Motor ${ENGINE_VERSION}. Herramienta personal no afiliada a LALIGA. La API utilizada para lectura no está documentada públicamente y puede cambiar.</div></div>
<script>
const $=id=>document.getElementById(id);let lastSync=null;function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]))}function money(v){return Number(v||0).toFixed(2)+' M€'}
async function loadLeagues(){const r=await fetch('/api/fantasy/sync');if(r.status===401){$('loginBox').classList.remove('hidden');$('leagueBox').classList.add('hidden');return false}const d=await r.json();if(!r.ok){$('connectStatus').textContent='No se pudieron leer tus ligas.';return false}$('league').innerHTML=d.leagues.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.name)+'</option>').join('');$('loginBox').classList.add('hidden');$('leagueBox').classList.remove('hidden');$('connectStatus').textContent='Cuenta conectada en modo lectura.';return true}
$('connect').onclick=async()=>{const email=$('email').value.trim(),password=$('password').value;$('connectStatus').textContent='Conectando…';const r=await fetch('/api/fantasy/laliga-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});$('password').value='';const d=await r.json();if(!r.ok){$('connectStatus').textContent=d.socialLoginMayRequireOfficialApp?'No se pudo iniciar sesión. Si usas Google/Apple necesitaremos el flujo alternativo.':'No se pudo iniciar sesión.';return}await loadLeagues()};
$('disconnect').onclick=async()=>{await fetch('/api/fantasy/laliga-logout',{method:'POST'});location.reload()};$('exit').onclick=async()=>{await fetch('/api/fantasy/private-logout',{method:'POST'});location.reload()};
function row(p){return '<div class="player"><div class="pos">'+esc(p.position)+'</div><div><b>'+esc(p.name)+'</b><small>'+money(p.marketValue)+' · proy. '+p.safeExpectedPoints+'</small></div><div class="score">'+p.expectedPoints+'</div></div>'}
function render(plan,sync){const l=plan.lineup,m=plan.market;let h='<div class="metrics"><div class="metric"><span>Saldo</span><b>'+money(sync.money.balance)+'</b></div><div class="metric"><span>Formación</span><b>'+esc(l.ok?l.formation:'—')+'</b></div><div class="metric"><span>Proyección XI</span><b>'+(l.ok?l.expectedPoints:'—')+'</b></div></div>';h+='<div class="section"><h3>Prioridades de hoy</h3>'+plan.priorities.map(p=>'<div class="priority"><span class="n">'+p.priority+'</span><div><b>'+esc(p.action)+(p.player?' · '+esc(p.player):'')+'</b><small>'+(p.maxBid?'Puja máxima '+money(p.maxBid)+' · ':'')+(p.minimumAsk?'Venta desde '+money(p.minimumAsk)+' · ':'')+esc(p.reason||'')+'</small></div></div>').join('')+'</div>';if(l.ok)h+='<div class="section"><h3>XI recomendado</h3>'+l.lineup.map(row).join('')+'</div>';if(l.warnings?.length)h+='<div class="section"><h3>Alertas</h3>'+l.warnings.map(x=>'<div class="warn">⚠ '+esc(x)+'</div>').join('')+'</div>';h+='<div class="section"><h3>Comprar / reinvertir</h3>'+(m.buy.length?m.buy.slice(0,5).map(p=>'<div class="item"><strong><span class="buy">FICHAR · '+esc(p.name)+'</span><span>máx '+money(p.maxBid)+'</span></strong><p>'+esc(p.purpose)+' · '+esc(p.reason)+'</p></div>').join(''):'<div class="notice">Hoy no hay compra clara con los datos disponibles.</div>')+'</div>';h+='<div class="section"><h3>Vender / proteger capital</h3>'+(m.sell.length?m.sell.slice(0,5).map(p=>'<div class="item"><strong><span class="sell">VENDER · '+esc(p.name)+'</span><span>desde '+money(p.minimumAsk)+'</span></strong><p>'+esc(p.reason)+' · tendencia '+p.trendMomentum+'%</p></div>').join(''):'<div class="notice">No hay venta urgente detectada.</div>')+'</div>';$('output').innerHTML=h}
$('sync').onclick=async()=>{const id=$('league').value;$('connectStatus').textContent='Leyendo plantilla y mercado…';const r=await fetch('/api/fantasy/sync?leagueId='+encodeURIComponent(id));const s=await r.json();if(!r.ok){$('connectStatus').textContent='No se pudo sincronizar la liga.';return}lastSync=s;const a=await fetch('/api/fantasy/analyze',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({squad:s.squad,players:s.squad,market:s.market,balance:s.money.balance,reserve:.1})});const p=await a.json();render(p,s);$('connectStatus').textContent='Plan actualizado con datos reales de tu liga.'};loadLeagues();
</script></body></html>`;
}

async function handleFantasyRequest(request, env = {}) {
  const url = new URL(request.url);
  const isFantasy = url.pathname === '/fantasy' || url.pathname.startsWith('/api/fantasy/');
  if (!isFantasy) return null;

  if (url.pathname === '/api/fantasy/private-login') return privateLogin(request, env);
  if (!await privateAuthorized(request, env)) {
    if (url.pathname === '/fantasy' && request.method === 'GET') return new Response(privateLoginHtml(), { status: 200, headers: HTML_HEADERS });
    return json({ ok: false, error: 'private_access_required' }, 401);
  }
  if (url.pathname === '/api/fantasy/private-logout') return privateLogout();
  if (url.pathname === '/api/fantasy/laliga-login') return loginLaligaFantasy(request);
  if (url.pathname === '/api/fantasy/laliga-logout') return logoutLaligaFantasy();
  if (url.pathname === '/api/fantasy/sync') return syncFantasyAccount(request, env);

  if (url.pathname === '/fantasy') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return new Response(fantasyHtml(), { status: 200, headers: HTML_HEADERS });
  }
  if (url.pathname === '/api/fantasy/status') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json({ ok: true, engineVersion: ENGINE_VERSION, product: 'BetPro Fantasy AI', mode: 'STANDARD', private: true, capabilities: ['REAL_ACCOUNT_READ_ONLY_SYNC','LINEUP_OPTIMIZER','BUY_RECOMMENDATIONS','SELL_RECOMMENDATIONS','MAX_BID','PRICE_HISTORY','DAILY_REINVESTMENT_PLAN'], writesEnabled: false });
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
  return json({ ok: false, error: 'not_found' }, 404);
}

export { fantasyHtml, handleFantasyRequest, privateAuthorized };
export default handleFantasyRequest;
