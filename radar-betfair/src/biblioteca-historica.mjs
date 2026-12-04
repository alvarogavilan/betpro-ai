#!/usr/bin/env node
// Huecos de la biblioteca histórica que solo se pueden rellenar desde GitHub Actions (desde el contenedor esas webs
// responden 403): historial de ESPN día a día de los deportes de EE. UU. con su línea de apuestas, y descubrimiento de
// los ficheros de cuotas de archivos públicos (sportsbookreviewsonline, tennis-data…).
// Uso: node src/biblioteca-historica.mjs espn <deporte> <desde AAAA-MM-DD> <carpeta>
//      node src/biblioteca-historica.mjs enlaces <url> [<url>…]      → imprime los .xlsx/.xls/.csv enlazados
import { fileURLToPath } from 'node:url';
import { registro, guardar } from './recolector.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
/** deporte → [tipo para registro(), ruta de ESPN, parámetros extra (las universidades necesitan «groups» y «limit»)] */
export const DEPORTES_HIST = {
  nba: ['baloncesto', 'basketball/nba', ''], wnba: ['baloncesto', 'basketball/wnba', ''],
  ncaab: ['baloncesto', 'basketball/mens-college-basketball', '&groups=50&limit=500'],
  ncaaw: ['baloncesto', 'basketball/womens-college-basketball', '&groups=50&limit=500'],
  nhl: ['hockey', 'hockey/nhl', ''], mlb: ['beisbol', 'baseball/mlb', ''],
  nfl: ['futbol_americano', 'football/nfl', ''], ncaaf: ['futbol_americano', 'football/college-football', '&groups=80&limit=300'],
  // Oceanía y rugby (Bet365 los cubre todos): AFL, NRL, Super Rugby, Premiership, URC, Top 14, Seis Naciones, Rugby Championship
  afl: ['futbol_australiano', 'australian-football/afl', ''], nrl: ['rugby_league', 'rugby-league/3', ''],
  super_rugby: ['rugby', 'rugby/242041', ''], premiership_rugby: ['rugby', 'rugby/267979', ''], urc: ['rugby', 'rugby/270557', ''],
  top14: ['rugby', 'rugby/270559', ''], seis_naciones: ['rugby', 'rugby/180659', ''], rugby_championship: ['rugby', 'rugby/244293', ''],
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(fetchFn, url) {
  for (let i = 0; ; i++) {
    let r;
    try { r = await fetchFn(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } }); }
    catch (e) { if (i >= 3) throw e; await espera(2000 * 2 ** i); continue; }
    if (r.ok) return r.json();
    if (r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status}`);
    if (i >= 3) throw new Error(`HTTP ${r.status}`); await espera(2000 * 2 ** i);
  }
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Descarga día a día desde «desde» hasta hoy; guarda por mes (mismo formato que la biblioteca viva). */
export async function historialEspn(deporte, desde, dir, { fetchFn = globalThis.fetch, log = console.log, hoy = new Date() } = {}) {
  const [tipo, ruta, extra] = DEPORTES_HIST[deporte] || []; if (!ruta) throw new Error(`deporte desconocido: ${deporte}`);
  let total = 0, conCuotas = 0, fallos = 0, lote = [];
  for (let d = new Date(`${desde}T00:00:00Z`); d < hoy; d = new Date(d.getTime() + 864e5)) {
    try {
      const evs = (await json(fetchFn, `${ESPN}/${ruta}/scoreboard?dates=${ymd(d)}${extra}`)).events || [];
      for (const ev of evs) { const r = registro(ev, tipo, deporte); if (r?.terminado) { lote.push(r); total++; if (r.cuotas) conCuotas++; } }
    } catch (e) { fallos++; if (fallos <= 5) log(`${deporte} ${ymd(d)}: ${e.message}`); }
    if (lote.length >= 3000 || d.getUTCDate() === 1) { if (lote.length) guardar(dir, `hist_espn_${deporte}`, lote); lote = []; }
  }
  if (lote.length) guardar(dir, `hist_espn_${deporte}`, lote);
  log(`${deporte}: ${total} partidos terminados · ${conCuotas} con línea de apuestas · ${fallos} días con error`);
  return { total, conCuotas, fallos };
}

/** Enlaces a ficheros de datos (.xlsx/.xls/.csv/.zip) en una página HTML, como URLs absolutas. */
export function enlacesDatos(html, base) {
  const out = new Set();
  for (const m of String(html).matchAll(/href\s*=\s*["']([^"']+\.(?:xlsx|xls|csv|zip))["']/gi)) {
    try { out.add(new URL(m[1].replace(/&amp;/g, '&'), base).href); } catch {}
  }
  return [...out];
}

async function main() {
  const [, , cmd, ...a] = process.argv;
  if (cmd === 'espn') { const r = await historialEspn(a[0], a[1] || '2015-01-01', a[2] || 'hist'); if (!r.total) process.exitCode = 1; return; }
  if (cmd === 'enlaces') {
    for (const u of a) {
      try { const r = await fetch(u, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'Mozilla/5.0 (betpro-biblioteca)' } });
        if (!r.ok) { console.error(`${u}: HTTP ${r.status}`); continue; }
        for (const x of enlacesDatos(await r.text(), u)) console.log(x);
      } catch (e) { console.error(`${u}: ${e.message}`); }
    }
    return;
  }
  console.error('uso: espn <deporte> <desde> <carpeta> | enlaces <url…>'); process.exitCode = 1;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
