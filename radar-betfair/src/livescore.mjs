// Marcadores de livescore.com (JSON público, sin clave). Amplía el directo a las ligas que ESPN no tiene
// (1.ª/2.ª RFEF, Serie C/D, Regionalligas, inferiores inglesas…). Solo marcadores y minutos de gol, nunca cuotas.
// Ligas: clave «ls.<CompId>». Historia: ~12 meses (lo que guarda LiveScore). Uso del CLI:
//   node src/livescore.mjs historial 2025-12-01 2026-12-05 salida.jsonl   (filas como las de historial-directo)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LS = 'https://prod-public-api.livescore.com/v1/api/app';
const CAB = { 'user-agent': 'Mozilla/5.0 (betpro-biblioteca)', accept: 'application/json' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(fetchFn, u, intentos = 3) {
  for (let i = 0; ; i++) {
    try { const r = await fetchFn(u, { headers: CAB, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
    catch (e) { if (i + 1 >= intentos) throw e; await espera(2000 * (i + 1)); }
  }
}
// La clave sale del país y el nombre de la competición sin la temporada («Serie A 25/26» → «serie-a»): LiveScore cambia
// el CompId de algunas ligas cada temporada y así la historia de una liga no se parte en trozos.
export const sinTemporada = (x) => String(x || '').replace(/\s+(\d{2}\/\d{2}|\d{4}\/\d{2,4}|\d{4})$/, '').trim();
export const slugLS = (n) => n.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// fases de una misma liga (grupos, Apertura/Clausura, play-off…) se juntan: más historia por liga
export const sinFase = (x) => String(x || '').replace(/:\s*(Group|Grupo|Girone|Apertura|Clausura|Torneo|Playoffs?|Play-offs?|Championship Round|Relegation Round|Regular Season|Round|Stage|Phase|Zone)\b.*$/i, '').trim();
export const nombreLS = (s) => `${s.Cnm}: ${sinFase(sinTemporada(s.CompN || s.Snm))}`;
export const claveLS = (s) => `ls.${slugLS(nombreLS(s))}`;
/** «23'» → 23 · «45+2'» → 45 · «HT»/«FT»/«NS» → null */
export function minutoLS(eps) { const m = String(eps ?? '').match(/^(\d+)(?:\+\d+)?'$/); return m ? Number(m[1]) : null; }
/** Partido en juego en el formato de espn.mjs (parte 1 si el minuto es ≤ 45 y no ha llegado el descanso). */
export function enJuegoLS(s, e) {
  const min = minutoLS(e.Eps); if (min == null) return null;
  const t1 = e.T1?.[0]?.Nm, t2 = e.T2?.[0]?.Nm; if (!t1 || !t2) return null;
  const segunda = min > 45 || e.Trh1 != null && e.Trh1 !== '' && min > 45;
  return { id: `ls${e.Eid}`, liga: claveLS(s), nombreLiga: nombreLS(s), local: t1, visitante: t2, gl: Number(e.Tr1 || 0), gv: Number(e.Tr2 || 0),
    parte: segunda ? 2 : 1, minuto: min, fuente: 'livescore', eid: String(e.Eid) };
}
/** Todos los partidos de fútbol en juego en LiveScore (una sola llamada); `ligas` filtra por clave ls.*. */
export async function partidosLS(fetchFn = globalThis.fetch, ligas = null) {
  const d = await json(fetchFn, `${LS}/live/soccer/0?MD=1`), out = [];
  for (const s of d.Stages || []) {
    if (ligas && !ligas.has(claveLS(s))) continue;
    for (const e of s.Events || []) { const p = enJuegoLS(s, e); if (p) out.push(p); }
  }
  return out;
}
const norm = (x) => String(x || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(fc|cf|cd|ud|sd|ad|sc|ac|afc|club|de|la|el|real|the|u\d+|ii|b)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
// palabras de un nombre de equipo sin siglas ni relleno («L.R. Vicenza» → [vicenza])
const palabras = (x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
  .filter((w) => w.length >= 3 && !/^(fc|cf|cd|ud|sd|ad|sc|ac|afc|club|the|real|u\d+|calcio|sporting|athletic|atletico|deportivo|united|city)$/.test(w));
/** ¿Es el mismo equipo con otro nombre? Mismas 5 primeras letras, uno contiene al otro o comparten una palabra de 4+ letras. */
export function mismoEquipo(x, y) {
  const a = norm(x), b = norm(y);
  if (!a || !b) return false;
  if (a.slice(0, 5) === b.slice(0, 5) || a.includes(b) || b.includes(a)) return true;
  const pb = new Set(palabras(y).filter((w) => w.length >= 4));
  return palabras(x).some((w) => w.length >= 4 && pb.has(w));
}
/** Mismo partido en ESPN y LiveScore (o en dos avisos): mismo marcador y los dos equipos iguales. */
export function mismoPartido(a, b) {
  return a.gl === b.gl && a.gv === b.gv && mismoEquipo(a.local, b.local) && mismoEquipo(a.visitante, b.visitante);
}
/** Competiciones de juveniles (U17-U19, Youth League, Primavera, reservas): Bet365 y Betfair no las dan en directo. */
export const JUVENIL = /youth|(^|[^a-z0-9])u-?1[5-9]([^0-9]|$)|primavera|reserve|junior|juvenil|academy/i;
/** Goles de la 1ª parte de un partido (minuto y equipo) y marcador al descanso. */
export async function golesLS(eid, fetchFn = globalThis.fetch) {
  const d = await json(fetchFn, `${LS}/incidents/soccer/${eid}?MD=1`);
  // el lado de cada gol sale del marcador acumulado (Sc) del propio incidente, no de campos ambiguos
  const g1 = [], ev = (d.Incs?.['1'] || []).filter((x) => Array.isArray(x.Sc)).sort((a, b) => Number(a.Min) - Number(b.Min) || (a.Sc[0] + a.Sc[1]) - (b.Sc[0] + b.Sc[1]));
  let p = [0, 0];
  for (const x of ev) { const s = x.Sc.map(Number); if (s[0] + s[1] !== p[0] + p[1] + 1) continue; g1.push({ min: Number(x.Min), lado: s[0] > p[0] ? 'l' : 'v' }); p = s; }
  const ht = d.Trh1 != null && d.Trh1 !== '' ? [Number(d.Trh1), Number(d.Trh2)] : null;
  return { goles: g1, descanso: ht, fin: d.Tr1 != null ? [Number(d.Tr1), Number(d.Tr2)] : null };
}
/** Filas de historia de un día: {liga, nombre, fecha, ht, m1, e1}. Pide el detalle solo si hubo 2+ goles al descanso. */
export async function diaLS(fecha, fetchFn = globalThis.fetch, pausa = 150) {
  const ymd = fecha.replace(/-/g, ''), d = await json(fetchFn, `${LS}/date/soccer/${ymd}/0?MD=1`), out = [];
  for (const s of d.Stages || []) for (const e of s.Events || []) {
    if (!/^(FT|AET|AP)$/.test(String(e.Eps)) || e.Trh1 == null || e.Trh1 === '') continue;
    const ht = Number(e.Trh1) + Number(e.Trh2); if (!Number.isFinite(ht)) continue;
    const f = { liga: claveLS(s), nombre: nombreLS(s), fecha, ht, m1: [] };
    if (ht >= 2) {
      try { const g = await golesLS(e.Eid, fetchFn); if (g.goles.length !== ht) continue; f.m1 = g.goles.map((x) => x.min); f.e1 = g.goles.map((x) => x.lado).join(''); }
      catch { continue; }
      if (pausa) await espera(pausa);
    }
    out.push(f);
  }
  return out;
}

/** Vuelve a calcular la clave de una fila guardada a partir de su nombre (por si cambia la forma de agrupar ligas). */
export function reclave(f) { const [c, ...r] = String(f.nombre).split(': '); const nombre = `${c}: ${sinFase(sinTemporada(r.join(': ')))}`; return { ...f, nombre, liga: `ls.${slugLS(nombre)}` }; }

async function main() {
  const [, , modo, desde, hasta, salida] = process.argv;
  if (modo === 'anadir') {   // node src/livescore.mjs anadir historial.jsonl DIAS: añade los últimos DIAS días que falten
    const f = desde, dias = Number(hasta || 3), filas = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => reclave(JSON.parse(l))) : [];
    const hay = new Set(filas.map((x) => x.fecha)); let n = 0;
    for (let k = dias; k >= 1; k--) {
      const dia = new Date(Date.now() - k * 86400000).toISOString().slice(0, 10); if (hay.has(dia)) continue;
      try { const nuevas = (await diaLS(dia)).map(reclave); filas.push(...nuevas); n += nuevas.length; } catch (e) { console.error(`${dia}: ${e.message}`); }
    }
    fs.writeFileSync(f, filas.map((x) => JSON.stringify(x)).join('\n') + '\n'); console.error(`LiveScore: +${n} partidos (total ${filas.length})`); return;
  }
  if (modo !== 'historial') { console.error('uso: node src/livescore.mjs historial AAAA-MM-DD AAAA-MM-DD salida.jsonl | anadir historial.jsonl DIAS'); process.exitCode = 1; return; }
  const out = fs.createWriteStream(salida || 'historial_livescore.jsonl'); let n = 0, dias = 0;
  for (let t = Date.parse(desde); t <= Date.parse(hasta); t += 86400000) {
    const dia = new Date(t).toISOString().slice(0, 10);
    try { const fs_ = await diaLS(dia); for (const f of fs_) out.write(JSON.stringify(f) + '\n'); n += fs_.length; dias++; }
    catch (e) { console.error(`${dia}: ${e.message}`); }
  }
  out.end(); console.error(`LiveScore ${desde}..${hasta}: ${dias} días, ${n} partidos`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
