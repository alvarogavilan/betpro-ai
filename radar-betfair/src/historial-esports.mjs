#!/usr/bin/env node
// Historial completo de esports con precios de antes del partido (gratis, sin clave): todos los partidos cerrados de
// Polymarket (CS2, LoL, Dota 2, Valorant) + la serie de precios de cada uno (API pública CLOB prices-history).
// Para cada partido guarda: equipos, inicio, al mejor de, torneo, ganador y el precio del equipo 1 a la apertura,
// 24 h, 6 h y 1 h antes y justo antes de empezar. Sirve para probar a ciegas la regla Elo-vs-precio con meses de datos.
// Uso: node src/historial-esports.mjs <salida.jsonl> [desde AAAA-MM-DD]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { API, SERIES, partido } from './esports.mjs';

export const DATA = 'https://data-api.polymarket.com/v2';   // 29/12/2026: prices-history del CLOB responde 410 (retirada); se usan las operaciones reales
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(fetchFn, url, intentos = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.final = true; throw e; }
      return await r.json();
    } catch (e) { if (e.final || i >= intentos - 1) throw e; await espera(1500 * 2 ** i); }
  }
}
const arr = (x) => { try { return Array.isArray(x) ? x : JSON.parse(x); } catch { return []; } };

/** Serie de precios [[t, p], …] → precios clave antes del inicio (segundos). */
export function preciosClave(hist, inicio) {
  const h = (hist || []).map((x) => [Number(x.t), Number(x.p)]).filter(([t, p]) => t < inicio && p > 0 && p < 1).sort((a, b) => a[0] - b[0]);
  if (!h.length) return null;
  const antes = (s) => { let v = null; for (const [t, p] of h) { if (t <= inicio - s) v = p; else break; } return v; };
  return { apertura: h[0][1], t_apertura: h[0][0], p24: antes(86400), p6: antes(21600), p1: antes(3600), cierre: h[h.length - 1][1], t_cierre: h[h.length - 1][0], n: h.length };
}

/** Operaciones de un mercado → serie [{t, p}] del equipo 1. De la más reciente a la más antigua, hasta 25 h antes del inicio. */
export async function serieDeOperaciones(fetchFn, cond, tok, ini, paginas = 25) {
  const h = []; let url = `${DATA}/trades?condition=${cond}&limit=1000`;
  for (let i = 0; i < paginas; i++) {
    const r = await json(fetchFn, url), d = r.data || [];
    for (const x of d) { const t = Number(x.timestamp), p = Number(x.price); if (t < ini && p > 0 && p < 1) h.push({ t, p: String(x.token_id) === String(tok) ? p : 1 - p }); }
    const cur = r.pagination?.next_cursor; if (!d.length || !cur || Math.min(...d.map((x) => Number(x.timestamp))) < ini - 90000) break;
    url = `${DATA}/trades?condition=${cond}&cursor=${encodeURIComponent(cur)}`;
  }
  return h;
}

export async function historial({ previo = new Map(), desde = '2024-01-01', fetchFn = globalThis.fetch, log = console.log, paralelo = 6, series = SERIES } = {}) {
  const lim = Date.parse(desde), partidos = [];
  for (const [j, s] of Object.entries(series)) {
    let n = 0;
    for (let off = 0; off < 60000; off += 100) {
      let evs;
      try { evs = await json(fetchFn, `${API}/events?series_id=${s}&closed=true&limit=100&offset=${off}&order=startDate&ascending=false`); }
      catch (e) { log(`${j} offset ${off}: ${e.message}`); break; }
      let viejos = 0;
      for (const ev of evs) {
        const p = partido(ev, j); if (!p || p.ganador == null || !Number.isFinite(p.inicio)) continue;
        if (p.inicio < lim) { viejos++; continue; }
        const m = (ev.markets || []).find((x) => x.sportsMarketType === 'moneyline');
        const tok = arr(m?.clobTokenIds); if (tok.length !== 2 || !m.conditionId) continue;
        partidos.push({ ...p, tok: tok[0], cond: m.conditionId, volumen: Number(m.volumeNum ?? m.volume) || null }); n++;
      }
      if (!evs.length || viejos === evs.length) break;   // la API da como mucho 100 por página
    }
    log(`${j}: ${n} partidos cerrados con resultado desde ${desde}`);
  }
  // precios antes del inicio a partir de las operaciones; lo ya guardado no se vuelve a pedir
  let hechos = 0, sinPrecio = 0, vistos = 0, parar = false;
  const muestra = (p, q, x) => { if (vistos < 6) { vistos++; log(`  sin precio (${p.juego} ${new Date(p.inicio).toISOString()} token ${String(p.tok).slice(0, 24)}… ${q}): ${String(x).slice(0, 200)}`); } };
  const out = new Array(partidos.length);
  let i = 0;
  async function trabajador() {
    while (i < partidos.length && !parar) {
      const k = i++, p = partidos[k], ini = Math.floor(p.inicio / 1000);
      const ya = previo.get(`${p.juego}:${p.id}`); if (ya) { out[k] = ya; continue; }
      let pc = null;
      try { const h = await serieDeOperaciones(fetchFn, p.cond, p.tok, ini); pc = preciosClave(h, ini); if (!pc) muestra(p, 'operaciones', `${h.length} antes del inicio`); } catch (e) { muestra(p, 'operaciones', e.message); }
      if (!pc) sinPrecio++;
      out[k] = { id: `${p.juego}:${p.id}`, juego: p.juego, inicio: new Date(p.inicio).toISOString(), equipos: p.eq, bo: p.bo, torneo: p.torneo,
        ganador: p.ganador, volumen: p.volumen, precio_eq1: pc };
      if (++hechos % 500 === 0) log(`  precios: ${hechos}/${partidos.length} (sin precio ${sinPrecio})`);
      if (hechos >= 1000 && sinPrecio === hechos) parar = true;   // la API no da nada: no gastar 15 minutos más
    }
  }
  await Promise.all(Array.from({ length: paralelo }, trabajador));
  log(`Total: ${out.length} partidos · con precio antes de empezar: ${hechos - sinPrecio} nuevos, ${out.filter((x) => x?.precio_eq1).length} en total`);
  return out.filter(Boolean).sort((a, b) => a.inicio.localeCompare(b.inicio));
}

async function main() {
  const f = process.argv[2] || 'polymarket_esports_historial.jsonl', desde = process.argv[3] || '2024-01-01';
  // SERIES_JSON = {"atp": 10365, …}: cualquier deporte de Polymarket (tenis, tenis de mesa, más esports)
  const previo = new Map();
  for (const r of fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []) if (r.precio_eq1) previo.set(r.id, r);
  console.log(`ya guardados con precio: ${previo.size}`);
  const regs = await historial({ previo, desde, series: process.env.SERIES_JSON ? JSON.parse(process.env.SERIES_JSON) : SERIES });
  const ids = new Set(regs.map((r) => r.id)); for (const r of previo.values()) if (!ids.has(r.id)) regs.push(r);   // nunca se pierde lo guardado
  regs.sort((a, b) => a.inicio.localeCompare(b.inicio));
  fs.writeFileSync(f, regs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  if (!regs.some((r) => r.precio_eq1)) { console.error('Ningún partido con precio: revisar la API'); process.exitCode = 1; }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
