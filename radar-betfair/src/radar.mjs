// Radar BetPro sobre Betfair: LIVE GOLES + ARBITRAJE, con registro propio y panel web.
// Arranque: node src/radar.mjs  (lee la configuración de variables de entorno)
import http from 'node:http';
import { execFile } from 'node:child_process';
import { config, missingConfig } from './config.mjs';
import { Betfair } from './betfair.mjs';
import { Ledger } from './ledger.mjs';
import { sendTelegram, golesMessage, arbitrageMessage, ritmoMessage } from './telegram.mjs';
import { FT_CODES, FH_CODES, captureLambdas, groupGoalMarkets, goalCandidates, classifyGoal, arbitrageCandidates, settle } from './scan.mjs';
import { renderDashboard } from './dashboard.mjs';
import { ApiFootball, loadLibrary, pickFixtures, readStats, liveCandidates, classifyLive, settleFromFixture } from './live.mjs';
import { buildFullLibrary } from './biblioteca-completa.mjs';
import fs from 'node:fs';
import path from 'node:path';

const log = (...a) => console.log(new Date().toISOString(), ...a);
const bf = new Betfair(config.betfair);
const ledger = new Ledger(config.dataDir);
const live = { lastCycle: null, lastError: null, events: 0, markets: 0, goles: [], arbitrajes: [], ritmo: [], opcionB: !!config.apiFootball.key, bibliotecaLigas: 0 };
const af = config.apiFootball.key ? new ApiFootball(config.apiFootball) : null;
const libFile = path.join(config.dataDir, 'biblioteca.json');
let library = loadLibrary(libFile);
live.bibliotecaLigas = library?.ligas?.length || 0;

// Biblioteca: se reconstruye sola una vez al día desde Wikipedia.
let libBuilding = false;
function refreshLibrary() {
  if (libBuilding) return;
  let age = Infinity;
  try { age = Date.now() - fs.statSync(libFile).mtimeMs; } catch {}
  if (age < 20 * 3600_000) return;
  libBuilding = true;
  buildFullLibrary({ log: (m) => log('Biblioteca:', m) }).then((lib) => {
    if (lib.ligas.length) { fs.writeFileSync(libFile, JSON.stringify(lib)); library = lib; live.bibliotecaLigas = lib.ligas.length; log(`Biblioteca actualizada: ${lib.ligas.length} ligas`); }
  }).catch((e) => log('Biblioteca: error', e.message)).finally(() => { libBuilding = false; });
}

// Opción B: estadísticas en directo y avisos de ritmo (también para partidos sin Betfair).
async function liveStatsStep(cands) {
  if (!af) return;
  const fixtures = await af.live();
  const chosen = pickFixtures(fixtures, config.apiFootball.statsPerCycle);
  const statsById = new Map();
  for (const f of chosen) statsById.set(f.fixture.id, readStats(await af.stats(f.fixture.id)));
  const prices = cands.map((c) => { const [home, away] = c.partido.split(' v '); return { home, away, scope: c.scope, odds: c.cuota, key: c.key, cand: c }; });
  const found = liveCandidates(chosen, statsById, library, prices, { ...config.goles, defaultLeagueGoals: config.apiFootball.defaultLeagueGoals });
  live.ritmo = found.map((c) => ({ ...c, nivel: classifyLive(c, config.goles) })).sort((a, b) => b.prob - a.prob);
  for (const c of live.ritmo) {
    if (!c.nivel) continue;
    const key = c.betfair ? c.betfair.key : c.key;
    if (ledger.state.sent[key]) continue;
    ledger.state.sent[key] = Date.now();
    if (c.nivel === 'AVISO') {
      const b = c.betfair.cand;
      const r = await sendTelegram(config.telegram, golesMessage({ ...b, prob: c.prob, stats: c.stats, importe: config.goles.stake }, config.betfair.webBase));
      ledger.add({ tipo: 'GOLES', liga: b.liga, partido: b.partido, mercado: b.mercado, seleccion: b.seleccion, minuto: c.minuto,
        goles_al_avisar: c.goles, cuota: b.cuota, prob_modelo: c.prob.toFixed(3), importe: config.goles.stake, market_id: b.marketId,
        selection_id: b.selectionId, detalle: `ritmo ${c.stats.shots}/${c.stats.sot}/${c.stats.corners} ` + (r.ok ? `telegram=${r.messageId}` : `telegram_error=${r.error}`) });
    } else {
      const r = await sendTelegram(config.telegram, ritmoMessage(c));
      ledger.add({ tipo: 'RITMO', liga: c.liga, partido: c.partido, mercado: c.mercado, seleccion: `cuota mínima ${c.cuotaMinima}`, minuto: c.minuto,
        goles_al_avisar: c.goles, cuota: c.cuotaMinima, prob_modelo: c.prob.toFixed(3), importe: config.goles.stake, market_id: '',
        selection_id: `af:${c.fixtureId}`, detalle: `ritmo ${c.stats.shots}/${c.stats.sot}/${c.stats.corners} base=${c.base} ` + (r.ok ? `telegram=${r.messageId}` : `telegram_error=${r.error}`) });
    }
    log('RITMO', c.nivel, c.partido, c.mercado, `p=${c.prob.toFixed(2)}`);
  }
  // Liquidar avisos RITMO (con el resultado al descanso o final de API-Football).
  const pendingRitmo = ledger.rows.filter((r) => r.tipo === 'RITMO' && r.resultado === 'pendiente').slice(0, 3);
  for (const r of pendingRitmo) {
    if (!af.canSpend()) break;
    const fx = (await af.fixture(r.selection_id.replace('af:', '')))[0];
    const res = settleFromFixture(r, fx);
    if (res) { r.resultado = res; r.beneficio = (res === 'ganada' ? Number(r.importe) * (Number(r.cuota) - 1) : -Number(r.importe)).toFixed(2); }
  }
}

async function catalogueByCode(codes, filter) {
  const out = [];
  for (const code of codes) {
    const res = await bf.listCatalogue({ eventTypeIds: ['1'], marketTypeCodes: [code], ...filter });
    for (const m of res) out.push({ ...m, marketType: code });
  }
  return out;
}

async function cycle() {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();

  // 1) Prepartido (próximas horas): goles esperados del Más/Menos 2.5 y arbitraje en 1X2.
  const preWindow = { marketStartTime: { from: iso(now - 5 * 60_000), to: iso(now + config.arbitraje.prematchHours * 3600_000) }, inPlayOnly: false };
  const preOU = await catalogueByCode(['OVER_UNDER_25'], preWindow);
  const preMO = await catalogueByCode(['MATCH_ODDS'], preWindow);
  const preBooks = await bf.listBooks([...preOU, ...preMO].map((m) => m.marketId));
  captureLambdas(preOU, preBooks, ledger.state, now);

  // 2) En directo: todos los mercados de goles + 1X2.
  const liveGoals = await catalogueByCode([...FT_CODES, ...FH_CODES], { inPlayOnly: true });
  const liveMO = await catalogueByCode(['MATCH_ODDS'], { inPlayOnly: true });
  const liveBooks = await bf.listBooks([...liveGoals, ...liveMO].map((m) => m.marketId));

  // 3) Goles.
  const groups = groupGoalMarkets(liveGoals);
  const cands = goalCandidates(groups, liveBooks, ledger.state, now, config.goles);
  live.goles = cands.map((c) => ({ ...c, nivel: classifyGoal(c, config.goles) })).sort((a, b) => b.prob - a.prob).slice(0, 60);
  for (const c of live.goles) {
    if (!c.nivel || ledger.state.sent[c.key]) continue;
    ledger.state.sent[c.key] = now;
    const tipo = c.nivel === 'AVISO' ? 'GOLES' : 'SOMBRA';
    let detalle = `prob=${c.prob.toFixed(3)} lambdaPre=${c.lambdaPre.toFixed(2)} restantes=${Math.round(c.restantes)}`;
    if (tipo === 'GOLES') {
      const r = await sendTelegram(config.telegram, golesMessage({ ...c, importe: config.goles.stake }, config.betfair.webBase));
      detalle += r.ok ? ` telegram=${r.messageId}` : ` telegram_error=${r.error}`;
    }
    ledger.add({ tipo, liga: c.liga, partido: c.partido, mercado: c.mercado, seleccion: c.seleccion, minuto: Math.round(c.minuto),
      goles_al_avisar: c.goles, cuota: c.cuota, prob_modelo: c.prob.toFixed(3), importe: config.goles.stake,
      market_id: c.marketId, selection_id: c.selectionId, detalle });
    log(tipo, c.partido, c.mercado, `@${c.cuota}`, `p=${c.prob.toFixed(2)}`);
  }

  // 3b) Opción B: estadísticas en directo (si hay clave). Un fallo aquí no para el resto.
  try { await liveStatsStep(cands); } catch (e) { log('Opción B:', e.message); live.lastErrorB = e.message; }

  // 4) Arbitraje (directo + prepartido).
  const allCat = [...preOU, ...preMO, ...liveGoals, ...liveMO];
  const arbs = arbitrageCandidates(allCat, [...preBooks, ...liveBooks], config.arbitraje, config.betfair.commission);
  live.arbitrajes = arbs;
  for (const a of arbs) {
    if (ledger.state.sent[a.key]) continue;
    ledger.state.sent[a.key] = now;
    const r = await sendTelegram(config.telegram, arbitrageMessage(a, config.betfair.webBase));
    ledger.add({ tipo: 'ARBITRAJE', liga: a.liga, partido: a.partido, mercado: a.mercado, seleccion: a.type,
      cuota: a.legs.map((l) => l.price).join('/'), importe: a.spent, market_id: '', resultado: 'arbitraje',
      beneficio: a.profit, detalle: r.ok ? `telegram=${r.messageId}` : `telegram_error=${r.error}` });
    log('ARBITRAJE', a.partido, a.mercado, `${(a.pct * 100).toFixed(2)}%`);
  }

  // 5) Liquidar pendientes con el resultado oficial de Betfair.
  const pend = ledger.pending().slice(0, 200);
  if (pend.length) {
    const books = await bf.listBooks([...new Set(pend.map((r) => r.market_id))]);
    if (settle(pend, books, config.betfair.commission)) log('Liquidadas apuestas pendientes');
  }
  ledger.save();
  live.lastCycle = new Date().toISOString();
  live.events = groups.size;
  live.markets = liveBooks.length + preBooks.length;
  live.lastError = null;
}

let lastGit = 0;
function gitBackup() {
  if (!config.gitBackup || Date.now() - lastGit < 6 * 3600_000) return;
  lastGit = Date.now();
  const dir = config.dataDir;
  const run = (args) => new Promise((ok) => execFile('git', ['-C', dir, ...args], (e, so, se) => ok({ e, so, se })));
  (async () => {
    await run(['add', '.']);
    const c = await run(['commit', '-m', `Registro radar ${new Date().toISOString().slice(0, 16)}`]);
    if (!c.e) {
      const p = await run(['push']);
      log(p.e ? `Copia en GitHub fallida: ${p.se}` : 'Registro copiado en GitHub');
    }
  })();
}

async function loop() {
  try { await cycle(); }
  catch (e) { live.lastError = String(e.message || e); log('Error de ciclo:', live.lastError); }
  gitBackup();
  refreshLibrary();
  await dailySummary().catch(() => {});
  setTimeout(loop, config.cycleSeconds * 1000);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (config.dashboardToken && url.searchParams.get('t') !== config.dashboardToken) { res.writeHead(401); return res.end('Falta el token'); }
  if (url.pathname === '/salud') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: !live.lastError, ...live, goles: undefined, arbitrajes: undefined })); }
  if (url.pathname === '/registro.csv') { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' }); return res.end(require_csv()); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(renderDashboard({ live, ledger, config }));
}).listen(config.port, () => log(`Panel en http://0.0.0.0:${config.port}`));

function require_csv() {
  return ['tipo,fecha_hora,partido,mercado,cuota,prob_modelo,resultado,beneficio',
    ...ledger.rows.map((r) => [r.tipo, r.fecha_hora, `"${r.partido}"`, `"${r.mercado}"`, r.cuota, r.prob_modelo, r.resultado, r.beneficio].join(','))].join('\n');
}

const missing = missingConfig();
if (missing.length) {
  log(`Faltan variables: ${missing.join(', ')}. El panel arranca, el radar no.`);
  live.lastError = `Faltan variables: ${missing.join(', ')}`;
} else {
  log('Radar arrancado');
  startupMessage().finally(loop);
}

// Mensaje de arranque (máximo uno cada 12 h, para que la actualización nocturna no moleste).
async function startupMessage() {
  if (Date.now() - (ledger.state.lastStartMsg || 0) < 12 * 3600_000) return;
  ledger.state.lastStartMsg = Date.now();
  ledger.save();
  const panel = config.publicUrl ? `\nPanel: ${config.publicUrl}` : '';
  await sendTelegram(config.telegram, `✅ <b>Radar BetPro en marcha</b>\nVigilando Betfair: ⚽ LIVE GOLES y 💱 ARBITRAJE.${panel}`).catch(() => {});
}

// Resumen diario a partir de las 23:00 (hora de España).
async function dailySummary() {
  const now = new Date();
  const madrid = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t) => madrid.find((x) => x.type === t)?.value;
  const day = `${get('year')}-${get('month')}-${get('day')}`;
  if (Number(get('hour')) < 23 || ledger.state.lastSummary === day) return;
  ledger.state.lastSummary = day;
  ledger.save();
  const today = ledger.rows.filter((r) => r.fecha_hora.slice(0, 10) === now.toISOString().slice(0, 10));
  const line = (tipo, label) => {
    const s = ledger.summary(tipo);
    const hoy = today.filter((r) => r.tipo === tipo).length;
    return `${label}: hoy ${hoy} · total ${s.ganadas}/${s.n} acertadas${s.pct === null ? '' : ` (${(s.pct * 100).toFixed(0)} %)`} · ${s.beneficio.toFixed(2)} €`;
  };
  const arbs = today.filter((r) => r.tipo === 'ARBITRAJE').length;
  await sendTelegram(config.telegram, ['📒 <b>Resumen del día</b>', line('GOLES', '⚽ Avisos de goles'), line('SOMBRA', '🧪 Sombra (sin aviso)'), `💱 Arbitrajes hoy: ${arbs}`].join('\n')).catch(() => {});
}
