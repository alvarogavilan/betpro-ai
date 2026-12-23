#!/usr/bin/env node
// Pago anticipado (2 goles de ventaja): cronología de goles de las ligas de football-data desde ESPN, día a día.
// Desde el contenedor ESPN da 403; se ejecuta en GitHub Actions (workflow pago-anticipado.yml) y sube el resultado a
// la release biblioteca-datos como pago_anticipado__espn_<liga>.jsonl.gz.
// Uso: node espn_futbol_hist.mjs <liga ESPN, p. ej. eng.1> <desde AAAA-MM-DD> <hasta AAAA-MM-DD> <salida.jsonl>
import fs from 'node:fs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (x) => { const v = Number(x); return Number.isFinite(v) ? v : null; };
async function json(url) {
  for (let i = 0; ; i++) {
    let r;
    try { r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } }); }
    catch (e) { if (i >= 3) throw e; await espera(2000 * 2 ** i); continue; }
    if (r.ok) return r.json();
    if (r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status}`);
    if (i >= 3) throw new Error(`HTTP ${r.status}`); await espera(2000 * 2 ** i);
  }
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Evento de ESPN → {f, l, v, gl, gv, g:[[segundos, 'l'|'v', pen, propia]], r:[[seg, 'l'|'v']]} (solo terminados). */
export function partido(ev) {
  const c = ev?.competitions?.[0]; if (!c) return null;
  const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away');
  const st = c.status?.type || ev.status?.type || {};
  if (!h || !a || !st.completed) return null;
  const det = c.details || [];
  const lado = (d) => (d.team?.id === h.team?.id ? 'l' : 'v');
  return { id: ev.id, f: ev.date, l: h.team?.displayName, v: a.team?.displayName, gl: num(h.score), gv: num(a.score),
    g: det.filter((d) => d.scoringPlay).map((d) => [num(d.clock?.value), lado(d), d.clock?.displayValue || null, !!d.penaltyKick, !!d.ownGoal]),
    r: det.filter((d) => d.redCard).map((d) => [num(d.clock?.value), lado(d)]) };
}

async function main() {
  const [, , liga, desde, hasta, salida] = process.argv;
  const out = fs.createWriteStream(salida);
  let n = 0, completos = 0, fallos = 0;
  for (let d = new Date(`${desde}T00:00:00Z`); d <= new Date(`${hasta}T00:00:00Z`); d = new Date(d.getTime() + 864e5)) {
    try {
      const evs = (await json(`${ESPN}/${liga}/scoreboard?dates=${ymd(d)}`)).events || [];
      for (const ev of evs) { const p = partido(ev); if (!p) continue; n++; if (p.g.length === p.gl + p.gv) completos++; out.write(JSON.stringify(p) + '\n'); }
    } catch (e) { fallos++; if (fallos <= 5) console.log(`${liga} ${ymd(d)}: ${e.message}`); if (!n && fallos >= 10) break; }
  }
  out.end();
  console.log(`${liga}: ${n} partidos terminados · ${completos} con todos los goles · ${fallos} días con error`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
