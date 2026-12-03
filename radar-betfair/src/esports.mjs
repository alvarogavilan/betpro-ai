#!/usr/bin/env node
// Picks de esports (CS2, LoL, Dota 2, Valorant) gratis y sin clave: partidos y precios de la API pública de Polymarket
// + ratings Elo del comité (EsportsBench hasta sep-2026, se actualizan solos con cada resultado nuevo).
// Regla (scripts/comite/esports/odds_test.py): cuando el Elo da al equipo ≥ 5 puntos más que el precio, el precio
// se movió hacia el Elo el 62 % de las veces (+5,6 puntos de media, estable en los 3 tercios). Bet365 se comprueba a mano.
// Uso: node src/esports.mjs estado-esports.json   (env BUZON, TELEGRAM_*, BANCA, APUESTA_MIN/MAX, HORAS=36)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stakeValor, eur, banca } from './plan.mjs';

export const API = 'https://gamma-api.polymarket.com';
export const SERIES = { cs2: 10310, lol: 10311, dota2: 10309, val: 10369 };
export const JUEGO = { cs2: 'Counter-Strike 2', lol: 'League of Legends', dota2: 'Dota 2', val: 'Valorant' };
export const UMBRAL = 0.05, MIN_N = 5, MAX_DIF = 0.25, MAX_DIAS_SIN_JUGAR = 120;
const pc = (x) => `${Math.round(100 * x)} %`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const normEq = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SUF = /\b(team|esports|esport|e sports|gaming|club|gg|org)\b/g;
const pelado = (k) => k.replace(SUF, ' ').replace(/\s+/g, ' ').trim();
const INDICE = new WeakMap();
/** Clave del equipo en los ratings (o null). Prueba el nombre tal cual, con/sin «team», y sin sufijos (esports, gaming…). */
export function buscar(R, nombre) {
  const n = normEq(nombre); if (!n) return null;
  for (const c of [n, `team ${n}`, n.replace(/^team /, '')]) if (R[c]) return c;
  let ix = INDICE.get(R);
  if (!ix) { ix = new Map(); for (const k of Object.keys(R)) { const p = pelado(k); if (p && (!ix.has(p) || R[k][1] > R[ix.get(p)][1])) ix.set(p, k); } INDICE.set(R, ix); }
  return ix.get(pelado(n)) || null;
}
export function probElo(r1, r2, a = 1) {
  const p = 1 / (1 + 10 ** (-(r1 - r2) / 400)), x = Math.log(p / (1 - p));
  return 1 / (1 + Math.exp(-a * x));
}
const fechaApi = (s) => { if (!s) return NaN; const t = String(s).trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'); const v = Date.parse(t); return Number.isFinite(v) ? v : Date.parse(s); };
const arr = (x) => { try { return Array.isArray(x) ? x : JSON.parse(x); } catch { return []; } };
/** Evento de Polymarket → partido {id, juego, eq:[a,b], precios:[pa,pb], inicio, bo, torneo, ganador(0|1|null)}. */
export function partido(ev, juego) {
  const m = (ev.markets || []).find((x) => x.sportsMarketType === 'moneyline') ; if (!m) return null;
  const eq = arr(m.outcomes), pr = arr(m.outcomePrices).map(Number);
  if (eq.length !== 2 || pr.length !== 2 || !/ vs\.? /i.test(ev.title || m.question || '')) return null;
  const inicio = fechaApi(m.gameStartTime || ev.startTime || ev.startDate);
  const bo = ((ev.title || '').match(/\(BO(\d)\)/i) || [])[1];
  const torneo = ((ev.title || '').split(' - ').slice(1).join(' - ') || '').trim();
  const resuelto = m.closed && (m.umaResolutionStatus === 'resolved' || pr.some((x) => x === 1));
  const ganador = resuelto ? (pr[0] === 1 ? 0 : pr[1] === 1 ? 1 : null) : null;
  return { id: String(ev.id || m.id), juego, eq, precios: pr, inicio, bo: bo ? Number(bo) : null, torneo, cerrado: !!m.closed, ganador };
}

// ------------------------------------------------------------------ ratings
export function cargarBase() { return JSON.parse(fs.readFileSync(new URL('./datos/esports_elo.json', import.meta.url), 'utf8')); }
/** Ratings vivos de un juego: base del comité + cambios guardados en el estado. */
export function ratings(base, estado, juego) { return Object.assign({}, base.equipos[juego], (estado.elo || {})[juego] || {}); }
/** Aplica un resultado (Elo del comité: K × (1 + boost·e^(−n/15)), equipos nuevos con «init»). */
export function actualizar(R, P, a, b, ganaA, dia) {
  for (const t of [a, b]) if (!R[t]) R[t] = [P.init, 0, dia];
  const e = (ganaA ? 1 : 0) - 1 / (1 + 10 ** (-(R[a][0] - R[b][0]) / 400));
  const k = (n) => P.K * (1 + P.boost * Math.exp(-n / 15));
  const ka = k(R[a][1]), kb = k(R[b][1]);
  R[a] = [Math.round((R[a][0] + ka * e) * 10) / 10, R[a][1] + 1, dia];
  R[b] = [Math.round((R[b][0] - kb * e) * 10) / 10, R[b][1] + 1, dia];
}

/** Picks del día: partidos sin empezar en las próximas `horas` donde el Elo supera al precio en ≥ UMBRAL. */
export function seleccionar(partidos, base, estado, ahora = Date.now(), horas = 36) {
  const out = [];
  for (const p of partidos) {
    if (p.cerrado || !(p.inicio > ahora + 10 * 60000 && p.inicio < ahora + horas * 3600000)) continue;
    const R = ratings(base, estado, p.juego), P = base.params[p.juego];
    const ka = buscar(R, p.eq[0]), kb = buscar(R, p.eq[1]);
    if (!ka || !kb || ka === kb || R[ka][1] < MIN_N || R[kb][1] < MIN_N) continue;
    // rating viejo (cambio de plantilla, inactividad) → no se fía
    const lim = new Date(ahora - MAX_DIAS_SIN_JUGAR * 86400000).toISOString().slice(0, 10);
    if (R[ka][2] < lim || R[kb][2] < lim) continue;
    const [x, y] = p.precios; if (!(x > 0.03 && y > 0.03 && x < 0.97 && y < 0.97)) continue;
    const pm = [x / (x + y), y / (x + y)], pe0 = probElo(R[ka][0], R[kb][0], P.calib_a), pe = [pe0, 1 - pe0];
    const lado = pe[0] - pm[0] >= pe[1] - pm[1] ? 0 : 1, dif = pe[lado] - pm[lado];
    if (dif < UMBRAL || dif > MAX_DIF) continue;   // > 25 puntos suele ser un error de nombre o un equipo cambiado
    const pj = (pe[lado] + pm[lado]) / 2;            // el Elo solo no basta: se mezcla con el precio
    const cuotaMinima = Math.round((1.02 / pj) * 100) / 100;
    out.push({ id: p.id, juego: p.juego, local: p.eq[0], visitante: p.eq[1], equipo: p.eq[lado], lado, inicio: new Date(p.inicio).toISOString(),
      bo: p.bo, torneo: p.torneo, pElo: +pe[lado].toFixed(3), pMercado: +pm[lado].toFixed(3), dif: +dif.toFixed(3), cuotaMinima,
      valor: +(pj * (1 / pm[lado]) - 1).toFixed(4), cuota: +(1 / pm[lado]).toFixed(2),
      analisis: fichaEsports(p, lado, R, ka, kb, pe, pm, estado) });
  }
  return out.sort((a, b) => b.dif - a.dif);
}
const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');
export function fichaEsports(p, lado, R, ka, kb, pe, pm, estado = {}) {
  const l = [], F = estado.forma || {};
  l.push(`${JUEGO[p.juego]}${p.torneo ? ` · ${esc(p.torneo)}` : ''}${p.bo ? ` · al mejor de ${p.bo}` : ''}.`);
  l.push(`Elo: ${esc(p.eq[0])} ${Math.round(R[ka][0])} (${R[ka][1]} partidos, último ${dm(R[ka][2])}) · ${esc(p.eq[1])} ${Math.round(R[kb][0])} (${R[kb][1]}, último ${dm(R[kb][2])}).`);
  const fa = F[`${p.juego}|${ka}`], fb = F[`${p.juego}|${kb}`];
  if (fa || fb) l.push(`Últimos resultados: ${esc(p.eq[0])} ${fa || '—'} · ${esc(p.eq[1])} ${fb || '—'}.`);
  l.push(`Modelo: ${esc(p.eq[lado])} gana el ${pc(pe[lado])}; el mercado le da el ${pc(pm[lado])} (+${Math.round(100 * (pe[lado] - pm[lado]))} puntos).`);
  l.push('Histórico de la regla: con ≥ 5 puntos de diferencia, el precio se movió hacia el Elo el 62 % de las veces (+5,6 puntos de media).');
  if (p.bo === 1) l.push('Ojo: al mejor de 1 hay más sorpresas; por eso la cuota mínima es exigente.');
  return l;
}

// ------------------------------------------------------------------ API
async function json(fetchFn, url) {
  const r = await fetchFn(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url.replace(API, '')}`);
  return r.json();
}
export async function abiertos(fetchFn = globalThis.fetch) {
  const out = [], errores = [];
  for (const [j, s] of Object.entries(SERIES)) {
    // la API da como mucho 100 eventos por página
    try { for (let off = 0; off < 2000; off += 100) { const evs = await json(fetchFn, `${API}/events?series_id=${s}&closed=false&limit=100&offset=${off}`); for (const ev of evs) { const p = partido(ev, j); if (p) out.push(p); } if (evs.length < 100) break; } }
    catch (e) { errores.push(`${j}: ${e.message}`); }
  }
  return { partidos: out, errores };
}
/** Resultados nuevos (desde `desde`, ms) para actualizar el Elo. */
export async function cerrados(desde, fetchFn = globalThis.fetch, paginas = 60) {
  const out = [], errores = [];
  for (const [j, s] of Object.entries(SERIES)) {
    try {
      for (let pg = 0; pg < paginas; pg++) {
        const evs = await json(fetchFn, `${API}/events?series_id=${s}&closed=true&limit=100&offset=${100 * pg}&order=endDate&ascending=false`);
        let viejo = false;
        for (const ev of evs) { const p = partido(ev, j); if (!p) continue; if (p.inicio < desde) { viejo = true; continue; } if (p.ganador != null) out.push(p); }
        if (viejo || evs.length < 100) break;
      }
    } catch (e) { errores.push(`${j}: ${e.message}`); }
  }
  return { partidos: out.sort((a, b) => a.inicio - b.inicio), errores };
}
/** Mete los resultados nuevos en el Elo y la forma; liquida los picks enviados. Devuelve los picks liquidados. */
export function aprender(estado, base, res) {
  estado.elo ||= {}; estado.hechos ||= {}; estado.forma ||= {}; estado.picks ||= [];
  const liq = [];
  for (const p of res) {
    if (estado.hechos[p.id]) continue;
    const R = (estado.elo[p.juego] ||= {}), V = ratings(base, estado, p.juego), P = base.params[p.juego];
    const ka = buscar(V, p.eq[0]) || normEq(p.eq[0]), kb = buscar(V, p.eq[1]) || normEq(p.eq[1]);
    for (const k of [ka, kb]) if (!R[k] && V[k]) R[k] = [...V[k]];
    actualizar(R, P, ka, kb, p.ganador === 0, new Date(p.inicio).toISOString().slice(0, 10));
    for (const [k, g] of [[ka, p.ganador === 0], [kb, p.ganador === 1]]) { const f = `${p.juego}|${k}`; estado.forma[f] = ((estado.forma[f] || '') + (g ? 'G' : 'P')).slice(-5); }
    estado.hechos[p.id] = p.inicio;
    const pk = estado.picks.find((x) => x.id === p.id && x.estado === 'pendiente');
    if (pk) { pk.estado = p.ganador === pk.lado ? 'ganado' : 'perdido'; liq.push(pk); }
  }
  const lim = Date.now() - 90 * 86400000;
  for (const [k, v] of Object.entries(estado.hechos)) if (v < lim) delete estado.hechos[k];
  return liq;
}
export function texto(p, b = banca()) {
  const h = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(p.inicio));
  return `🎮 <b>ESPORTS</b> · ${JUEGO[p.juego]} · ${h} (España)\n<b>${esc(p.local)} – ${esc(p.visitante)}</b>\n` +
    `Bet365 → Esports → ${JUEGO[p.juego]} → partido → <b>Ganador del partido</b>\nElige: <b>${esc(p.equipo)}</b>\n` +
    `Cuota mínima <b>${p.cuotaMinima.toFixed(2).replace('.', ',')}</b> · Importe <b>${eur(stakeValor('ESPORTS', p.valor, p.cuotaMinima, b))}</b>`;
}

async function main() {
  const file = process.argv[2] || 'estado-esports.json';
  let estado = {}; try { estado = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const base = cargarBase(), ahora = Date.now();
  const desde = estado.ultimo ? estado.ultimo - 2 * 86400000 : Date.parse('2026-09-15T00:00:00Z');
  const c = await cerrados(desde);
  const liq = aprender(estado, base, c.partidos);
  if (c.partidos.length) estado.ultimo = Math.max(estado.ultimo || 0, ...c.partidos.map((p) => p.inicio));
  const a = await abiertos();
  const enviados = new Set(estado.picks.map((p) => p.id));
  const picks = seleccionar(a.partidos, base, estado, ahora, Number(process.env.HORAS || 36)).filter((p) => !enviados.has(p.id));
  console.log(`esports: ${c.partidos.length} resultados nuevos · ${a.partidos.length} partidos abiertos · ${picks.length} picks · ${liq.length} liquidados`);
  for (const e of [...c.errores, ...a.errores]) console.log(`  aviso: ${e}`);
  const buzon = process.env.BUZON, apuntar = (x) => { let b = []; try { b = JSON.parse(fs.readFileSync(buzon, 'utf8')); } catch {} b.push(x); fs.writeFileSync(buzon, JSON.stringify(b)); };
  for (const p of picks) {
    console.log(texto(p).replace(/<[^>]+>/g, '') + '\n  ' + p.analisis.join('\n  '));
    // EN PAPEL desde el 03/12/2026: con 7.285 partidos (historial_test.py) la regla pierde contra los precios a los que se
    // puede apostar (−4 % a −11 %); solo «ganaba» contra el primer precio de Polymarket. Se siguen midiendo sin mandarlos.
    if (buzon && process.env.ESPORTS_ACTIVO === '1') apuntar({ tipo: 'esports', ...p });
    estado.picks.push({ id: p.id, juego: p.juego, equipo: p.equipo, lado: p.lado, local: p.local, visitante: p.visitante, inicio: p.inicio, cuotaMinima: p.cuotaMinima, estado: 'pendiente' });
  }
  if (buzon && liq.length) apuntar({ tipo: 'esports-liq', liq });
  const ok = estado.picks.filter((p) => p.estado !== 'pendiente');
  estado.balance = { n: ok.length, ganadas: ok.filter((p) => p.estado === 'ganado').length };
  estado.picks = estado.picks.filter((p) => p.estado === 'pendiente' ? ahora - Date.parse(p.inicio) < 7 * 86400000 : true).slice(-400);
  if (buzon) apuntar({ tipo: 'esports-bal', ...estado.balance });
  fs.writeFileSync(file, JSON.stringify(estado));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
