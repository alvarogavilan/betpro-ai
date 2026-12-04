#!/usr/bin/env node
// Historial del directo 1ª parte para las ligas que no están en Football Charts (Sudamérica, MLS, México, copas
// europeas…): descarga de ESPN (gratis, sin clave) todos los partidos terminados desde 2023 con el minuto de cada gol,
// y amplía src/datos/directo_1t_ligas.json con la ficha por minuto y el desplazamiento de cada liga, con el mismo
// método que las 34 ligas ya validadas (scripts/comite/ficha/directo_ligas.py: tasa por minuto y desplazamiento logit
// sobre la tasa global encogido con k = 200). Solo entra una liga con 200 partidos válidos y 50 casos o más.
// Uso: node src/historial-directo.mjs <salida.jsonl> [desde AAAA-MM-DD] [ligas separadas por comas]
//      node src/historial-directo.mjs --ampliar <entrada.jsonl> <directo_1t_ligas.json>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registro } from './recolector.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const NUEVAS = ['arg.1', 'arg.2', 'col.1', 'chi.1', 'per.1', 'uru.1', 'ecu.1', 'par.1', 'bol.1', 'ven.1', 'usa.1', 'usa.usl.1', 'mex.1', 'mex.2',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'conmebol.libertadores', 'conmebol.sudamericana'];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(fetchFn, url) {
  for (let i = 0; ; i++) {
    let r;
    try { r = await fetchFn(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } }); }
    catch (e) { if (i >= 3) throw e; await espera(1500 * 2 ** i); continue; }
    if (r.ok) return await r.json();
    const err = Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    if (r.status < 500 && r.status !== 429) throw err;   // 4xx: la consulta no vale, no se reintenta igual
    if (i >= 3) throw err; await espera(1500 * 2 ** i);
  }
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Registro de ESPN → fila compacta: minutos de los goles de la 1ª parte y total al descanso. */
export function fila(r) {
  if (!r?.terminado || !r.descanso || !Array.isArray(r.goles)) return null;
  // ESPN a veces no trae el detalle de los goles (o lo trae incompleto): solo vale si cuadra con el marcador final
  if (r.gl == null || r.gv == null || r.goles.length !== r.gl + r.gv) return null;
  const ht = r.descanso[0] + r.descanso[1];
  const m1 = r.goles.filter((g) => g.min != null && (g.min <= 45 || /^45'?\+/.test(g.txt || ''))).map((g) => Math.min(g.min, 45)).sort((a, b) => a - b);
  if (m1.length !== ht) return null;
  return { liga: r.liga, fecha: String(r.fecha).slice(0, 10), m1, ht };
}

export async function descargar({ desde = '2023-01-01', ligas = NUEVAS, fetchFn = globalThis.fetch, log = console.log } = {}) {
  const out = [], hoy = new Date();
  for (const lg of ligas) {
    let n = 0; const vistos = new Set();
    let modo = 0;   // 0: mes entero; 1: semanas; 2: día a día (ESPN rechaza con 400 algunos rangos largos)
    const tramos = (d, fin) => {
      if (modo === 0) return [[d, fin, '&limit=1000']];
      const paso = modo === 1 ? 7 : 1, t = [];
      for (let a = d; a <= fin; a = new Date(a.getTime() + paso * 864e5)) { const b = new Date(Math.min(fin.getTime(), a.getTime() + (paso - 1) * 864e5)); t.push([a, b, modo === 1 ? '&limit=200' : '']); }
      return t;
    };
    for (let d = new Date(`${desde}T00:00:00Z`); d < hoy; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
      const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      for (const [a, b, extra] of tramos(d, fin)) {
        const q = modo === 2 ? ymd(a) : `${ymd(a)}-${ymd(b)}`;
        try {
          const evs = (await json(fetchFn, `${ESPN}/${lg}/scoreboard?dates=${q}${extra}`)).events || [];
          for (const ev of evs) { if (vistos.has(ev.id)) continue; const f = fila(registro(ev, 'futbol', lg)); if (f) { vistos.add(ev.id); out.push(f); n++; } }
        } catch (e) {
          if (e.status === 400 && modo < 2) { modo++; log(`${lg} ${q}: HTTP 400, paso a ${modo === 1 ? 'semanas' : 'días'}`); d = new Date(d.getTime() - 1); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); break; }
          log(`${lg} ${q}: ${e.message}`);
        }
      }
    }
    log(`${lg}: ${n} partidos con minutos completos`);
  }
  return out;
}

const lgt = (p) => Math.log(p / (1 - p));
/** Ficha y desplazamiento de cada liga nueva, con la tasa global por estado («base_estado») de las 34 ligas validadas. */
export function ampliar(tabla, filas, { minPartidos = 200, minEstados = 50, k = 200 } = {}) {
  const g = tabla.base_estado; if (!g) throw new Error('falta base_estado en la tabla');
  const porLiga = {};
  for (const f of filas) (porLiga[f.liga] ||= []).push(f);
  const nuevas = {};
  for (const [lg, fs_] of Object.entries(porLiga)) {
    if (tabla.ligas[lg] && !tabla.ligas[lg].fuente_espn) continue;   // las de Football Charts no se tocan
    if (fs_.length < minPartidos) { nuevas[lg] = { partidos: fs_.length, fuera: 'menos de 200 partidos' }; continue; }
    const ficha = { partidos: fs_.length, goles_1t: +(fs_.reduce((s, f) => s + f.ht, 0) / fs_.length).toFixed(2),
      pct_1t_3mas: +(100 * fs_.filter((f) => f.ht >= 3).length / fs_.length).toFixed(1), por_minuto: {}, fuente_espn: true };
    for (let m = 17; m <= 26; m++) {
      const c = fs_.filter((f) => f.m1.filter((t) => t <= m).length === 2);
      if (c.length) ficha.por_minuto[m] = [c.length, +(100 * c.filter((f) => f.ht >= 3).length / c.length).toFixed(1)];
    }
    // estados: primer minuto 17-26 con exactamente 2 goles (igual que directo_ligas.py)
    let n = 0, y = 0, b = 0;
    for (const f of fs_) for (let m = 17; m <= 26; m++) if (f.m1.filter((t) => t <= m).length === 2) { n++; y += f.ht >= 3 ? 1 : 0; b += g[m]; break; }
    if (n < minEstados) { nuevas[lg] = { partidos: fs_.length, estados: n, fuera: `menos de ${minEstados} casos de 2 goles en el min 17-26` }; continue; }
    const off = (n / (n + k)) * (lgt(Math.min(0.98, Math.max(0.02, y / n))) - lgt(b / n));
    tabla.ligas[lg] = ficha; tabla.desplazamiento[lg] = Math.round(off * 1000) / 1000;
    nuevas[lg] = { partidos: fs_.length, estados: n, tasa: +(100 * y / n).toFixed(1), esperado: +(100 * b / n).toFixed(1), desplazamiento: tabla.desplazamiento[lg] };
  }
  return nuevas;
}

async function main() {
  if (process.argv[2] === '--ampliar') {
    const [, , , ent, tf] = process.argv;
    const filas = fs.readFileSync(ent, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const tabla = JSON.parse(fs.readFileSync(tf, 'utf8'));
    const r = ampliar(tabla, filas); console.log(JSON.stringify(r, null, 1));
    tabla.fuente = 'Football Charts (CC BY 4.0) 2023-2026 + ESPN 2023-2026 (ligas sin Football Charts)';
    fs.writeFileSync(tf, JSON.stringify(tabla)); return;
  }
  const [, , f, desde, ls] = process.argv;
  const filas = await descargar({ desde: desde || '2023-01-01', ligas: ls ? ls.split(',') : NUEVAS });
  fs.writeFileSync(f || 'historial_directo.jsonl', filas.map((x) => JSON.stringify(x)).join('\n') + '\n');
  if (!filas.length) { console.error('ESPN no devolvió partidos'); process.exitCode = 1; }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
