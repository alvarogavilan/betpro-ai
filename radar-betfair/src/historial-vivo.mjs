#!/usr/bin/env node
// Historial EN VIVO de la 1ª parte: por cada partido terminado, el comentario minuto a minuto de ESPN (gratis, sin clave):
// tiros, tiros a puerta, al palo, bloqueados, córners, faltas, tarjetas, fueras de juego y goles, cada uno con su minuto y su equipo,
// más las cuotas previas que traiga el resumen (pickcenter). Sirve para estudiar 0-0, 1 gol y 2 goles con la presión del partido.
// Uso: node src/historial-vivo.mjs <salida.jsonl> <desde AAAA-MM-DD> <ligas separadas por comas> [paralelo]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url, intentos = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    } catch (e) { if (e.status || i >= intentos - 1) throw e; }
    await espera(1500 * 2 ** i);
  }
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
/** «23'» → 23 · «45'+2'» → 45.2 (descuento de la 1ª parte) · «90'+3'» → 90.3 */
export function minuto(s) {
  const m = String(s || '').match(/(\d+)'?\s*(?:\+\s*(\d+))?/); if (!m) return null;
  return Number(m[1]) + (m[2] ? Math.min(Number(m[2]), 15) / 100 : 0);
}
/** Clasifica una jugada del comentario por su tipo o su texto. */
export function tipo(t, txt = '') {
  const s = `${t || ''} ${txt || ''}`.toLowerCase();
  if (/own goal|goal!|^goal|penalty - scored|\bgoal\b.*scored|\bscores\b/.test(s) && !/disallowed|no goal|ruled out|missed|saved/.test(s)) return 'G';
  if (/disallowed|ruled out|no goal|var/.test(s) && /goal/.test(s)) return 'GA';   // gol anulado
  if (/hit (the )?(woodwork|post|bar|crossbar)|woodwork/.test(s)) return 'P';
  if (/saved|on target|shot on target/.test(s)) return 'TP';                       // a puerta (parada)
  if (/blocked/.test(s)) return 'TB';
  if (/missed|off target|wide|over the bar|too high|shot off target/.test(s)) return 'TF';
  if (/attempt|shot/.test(s)) return 'T';
  if (/corner/.test(s)) return 'C';
  if (/red card|second yellow/.test(s)) return 'R';
  if (/yellow card/.test(s)) return 'A';
  if (/offside/.test(s)) return 'O';
  if (/foul|free kick/.test(s)) return 'F';
  if (/penalty/.test(s)) return 'PEN';
  if (/substitution/.test(s)) return 'S';
  return null;
}
/** Resumen de ESPN → partido compacto. */
export function compactar(js, liga, id) {
  const comp = js?.header?.competitions?.[0]; if (!comp) return null;
  const h = comp.competitors?.find((x) => x.homeAway === 'home'), a = comp.competitors?.find((x) => x.homeAway === 'away');
  if (!h || !a || !comp.status?.type?.completed) return null;
  const lado = (team) => { const n = String(team?.displayName || team?.name || ''), i = String(team?.id || '');
    return i && i === String(h.team?.id) ? 'l' : i && i === String(a.team?.id) ? 'v' : n && n === h.team?.displayName ? 'l' : n && n === a.team?.displayName ? 'v' : ''; };
  const ev = [], vistos = new Set();
  for (const c of js.commentary || []) {
    const p = c.play || {}; if (p.id) { if (vistos.has(p.id)) continue; vistos.add(p.id); }
    const t = tipo(p.type?.text, c.text); if (!t || t === 'S') continue;
    const m = minuto(c.time?.displayValue || p.clock?.displayValue); if (m == null) continue;
    let e = lado(p.team);
    if (!e && c.text) { const tx = c.text; if (h.team?.displayName && tx.includes(`(${h.team.displayName})`)) e = 'l'; else if (a.team?.displayName && tx.includes(`(${a.team.displayName})`)) e = 'v'; }
    // período (1/2) y, en tiros y goles, la posición en el campo (para estimar la calidad de la ocasión)
    const per = p.period?.number || (m <= 45.15 ? 1 : 2);
    if (/^(G|T|TP|TF|TB|P)$/.test(t) && p.fieldPositionX != null) ev.push([m, t, e, per, Math.round(p.fieldPositionX), Math.round(p.fieldPositionY)]);
    else ev.push([m, t, e, per]);
  }
  for (const k of js.keyEvents || []) {      // por si el comentario no trae goles/rojas
    const t = tipo(k.type?.text, k.text); if (t !== 'G' && t !== 'R') continue;
    const m = minuto(k.clock?.displayValue); if (m == null) continue;
    if (!ev.some((x) => x[1] === t && Math.abs(x[0] - m) < 1)) ev.push([m, t, lado(k.team)]);
  }
  ev.sort((x, y) => x[0] - y[0]);
  const pc = (js.pickcenter || [])[0] || (js.odds || [])[0] || null;
  const cu = pc ? { ou: pc.overUnder ?? null, l: pc.homeTeamOdds?.moneyLine ?? null, v: pc.awayTeamOdds?.moneyLine ?? null, x: pc.drawOdds?.moneyLine ?? null } : null;
  const st = (t) => Object.fromEntries((js.boxscore?.teams?.find((x) => x.homeAway === t)?.statistics || []).map((s) => [s.name, Number(s.displayValue) || 0]));
  return { id: `${liga}:${id}`, liga, fecha: comp.date || js.header?.gameDate || null, local: h.team?.displayName, visitante: a.team?.displayName,
    gl: Number(h.score), gv: Number(a.score), ev, cu, fin: { l: st('home'), v: st('away') }, n: (js.commentary || []).length };
}
export async function descargar(desde, ligas, paralelo = 6, log = console.log, salida = null) {
  let total = 0; const hoy = new Date();
  for (const lg of ligas) {
    const ids = new Set();
    for (let d = new Date(`${desde}T00:00:00Z`); d < hoy; d = new Date(d.getTime() + 7 * 864e5)) {
      const b = new Date(Math.min(hoy.getTime(), d.getTime() + 6 * 864e5));
      const meter = (js) => { for (const e of js.events || []) if (e.status?.type?.completed) ids.add(e.id); };
      try { meter(await json(`${ESPN}/${lg}/scoreboard?dates=${ymd(d)}-${ymd(b)}`)); }
      catch (e) {   // ESPN rechaza algunos rangos con 400: día a día
        for (let x = d; x <= b; x = new Date(x.getTime() + 864e5)) { try { meter(await json(`${ESPN}/${lg}/scoreboard?dates=${ymd(x)}`)); } catch (e2) { if (e2.status !== 400) log(`${lg} ${ymd(x)}: ${e2.message}`); } }
      }
    }
    const lista = [...ids]; let i = 0, n = 0, conCom = 0;
    const out = [];
    async function trabajador() {
      while (i < lista.length) {
        const id = lista[i++];
        try { const r = compactar(await json(`${ESPN}/${lg}/summary?event=${id}`), lg, id); if (r) { out.push(r); n++; if (r.ev.length >= 10) conCom++; } } catch {}
      }
    }
    await Promise.all(Array.from({ length: paralelo }, trabajador));
    if (salida) fs.appendFileSync(salida, out.map((r) => JSON.stringify(r)).join('\n') + (out.length ? '\n' : ''));
    total += n; log(`${lg}: ${lista.length} partidos · ${n} resúmenes · ${conCom} con comentario jugada a jugada`);
  }
  return total;
}
async function main() {
  const [salida, desde = '2023-07-01', ligas = 'eng.1', paralelo = '6'] = process.argv.slice(2);
  if (process.argv.includes('--muestra')) {   // diagnóstico: estructura del resumen de un partido
    const lg = ligas.split(',')[0]; let e = null;
    for (let k = 1; k <= 10 && !e; k++) { try { const js = await json(`${ESPN}/${lg}/scoreboard?dates=${ymd(new Date(Date.now() - k * 864e5))}`); e = (js.events || []).find((x) => x.status?.type?.completed); } catch (x) { console.log(k, x.message); } } const s = await json(`${ESPN}/${lg}/summary?event=${e.id}`);
    console.log(Object.keys(s)); console.log(JSON.stringify((s.commentary || []).slice(0, 6), null, 1).slice(0, 4000));
    console.log(JSON.stringify((s.keyEvents || []).slice(0, 3), null, 1).slice(0, 2000)); console.log(JSON.stringify(s.pickcenter?.[0] || s.odds?.[0] || null).slice(0, 1500));
    console.log(JSON.stringify(compactar(s, lg, e.id)).slice(0, 3000)); return;
  }
  fs.writeFileSync(salida, '');
  const n = await descargar(desde, ligas.split(','), Number(paralelo), console.log, salida);
  console.log('total', n);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
