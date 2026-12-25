// Dobles del viento NFL: cuando hay 2 o más picks de viento de la misma jornada, un mensaje aparte con las parejas.
// Estudio 22/12/2026 (scripts/comite/nfl/dobles_viento.py; 1.328 picks 2006-2026, viento medido, línea de cierre):
//  · sencillas a 1,95 netos (Betfair): +7,7 % por euro, bache 27 importes · sencillas a 1,87 (Bet365): +3,3 %, bache 36
//  · dobles a 1,87: +4,2 % por euro, bache 70 (2006-15: −3,3 %; 2016-26: +13 %) → las sencillas en Betfair son la base.
//  · sencillas completas + un 25 % extra en dobles: algo más de beneficio (+102 → +114 importes) y peor bache (27 → 40).
// Por eso las dobles son un EXTRA pequeño y opcional. Se guardan en <registro>/dobles, fuera del balance de los picks.
import fs from 'node:fs';
import path from 'node:path';
import { leer, esReal, diaMadrid } from './registro.mjs';
import { eur, enPausa } from './plan.mjs';

export const EXTRA = 0.25;      // parte del total de las sencillas de la jornada que va, además, a dobles
export const CUOTA_PATA = 1.87;   // solo para picks antiguos sin cuota; desde el 25/12 cada pata usa la suya (escalera de nfl-viento.mjs)
const c2 = (x) => Number(x).toFixed(2).replace('.', ',');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Jornada: día del partido en la costa este de EE. UU. (el Monday Night de las 2:15 en España es lunes, no martes). */
export const jornada = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
export const clavePareja = (a, b) => [a, b].sort().join('|');

export function leerDobles(dir) {
  const base = path.join(dir, 'dobles'); let fs_ = []; try { fs_ = fs.readdirSync(base).filter((f) => f.endsWith('.json')).sort(); } catch { return []; }
  return fs_.flatMap((f) => { try { return [{ ...JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')), _f: path.join(base, f) }]; } catch { return []; } });
}
export function guardarDobles(dir, d) { const { _f, ...x } = d, f = _f || path.join(dir, 'dobles', `${x.id}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(x, null, 1) + '\n'); }

/** Parejas que faltan por avisar, por jornada: picks de viento con dinero, pendientes y que aún no han empezado. */
export function planDobles(recs, yaHechas = [], ahora = Date.now()) {
  const hechas = new Set(yaHechas.flatMap((d) => d.parejas.map(([a, b]) => clavePareja(a, b)))), por = {};
  for (const r of recs) if (r.tipo === 'nfl' && esReal(r) && r.importe > 0 && r.estado === 'pendiente' && Date.parse(r.inicio) > ahora + 5 * 60000) (por[jornada(r.inicio)] ||= []).push(r);
  const out = [];
  for (const [dia, ps] of Object.entries(por).sort()) {
    if (ps.length < 2) continue;
    ps.sort((a, b) => (a.num ?? 999) - (b.num ?? 999) || a.id.localeCompare(b.id));
    const parejas = []; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (!hechas.has(clavePareja(ps[i].id, ps[j].id))) parejas.push([ps[i].id, ps[j].id]);
    if (!parejas.length) continue;
    const total = ps.reduce((s, r) => s + r.importe, 0) * EXTRA, todas = ps.length * (ps.length - 1) / 2;
    const importe = Math.max(0.1, Math.round((total / todas) * 10) / 10);
    const n = 1 + yaHechas.filter((d) => d.jornada === dia).length;
    out.push({ id: `dobles-${dia}-${n}`, jornada: dia, parejas, importe, cuota: Math.min(...ps.map((r) => r.cuota || CUOTA_PATA)), estado: 'pendiente', picks: ps });
  }
  return out;
}
export function textoDobles(d) {
  const por = new Map(d.picks.map((r) => [r.id, r])), n = d.parejas.length, completo = n === d.picks.length * (d.picks.length - 1) / 2;
  const fecha = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d.jornada}T12:00:00Z`)).toUpperCase();
  const letra = (id) => 'ABCDEFGHIJKLMNOPQRST'[d.picks.findIndex((r) => r.id === id)], sel = (r) => String(r.seleccion).replace(/ \(viento.*$/, '');
  const l = ['🔗🌬️ <b>DOBLES DEL VIENTO NFL</b> · extra opcional', `📅 Jornada del <b>${fecha}</b> · PREPARTIDO`, '',
    '<b>1º LAS SENCILLAS</b> (ya enviadas): son la base. Ponlas enteras, cada una donde llegue a su cuota mínima.', '',
    `<b>2º LAS DOBLES</b> → 🟢 <b>Bet365</b> (en Betfair Exchange no se pueden hacer)`];
  for (const r of d.picks) l.push(`<b>${letra(r.id)}</b> · ${esc(r.partido)} · ${esc(sel(r))}`);
  l.push('');
  if (completo && n > 1) l.push(`Mete las ${d.picks.length} en el mismo boleto y rellena solo la casilla <b>«Dobles»</b> (${n} apuestas): <b>${eur(d.importe)} por doble</b>.`);
  else l.push(`${completo ? 'Haz' : 'Hay un pick nuevo: haz solo'} ${n === 1 ? 'esta doble' : 'estas dobles'}, a <b>${eur(d.importe)}</b> cada una:`);
  if (n <= 15) l.push(d.parejas.map(([a, b]) => `${letra(a)}+${letra(b)}`).join(' · '));
  l.push(`💶 Total en dobles: <b>${eur(Math.round(n * d.importe * 100) / 100)}</b> · cada doble debe pagar ≥ <b>${c2(d.cuota ** 2)}</b>`, '',
    '⛔ No hagas triples ni una combinada con todas.',
    '🔎 En 20 años de datos las dobles suman algo de beneficio, pero con rachas malas más largas (2006-15 perdieron; 2016-26 ganaron). Si prefieres ir tranquilo, haz solo las sencillas.');
  return l.join('\n');
}
/** Manda los avisos de dobles que falten y los guarda. Devuelve cuántos ha enviado. */
export async function avisarDobles(dir, enviar, msgId = () => null, ahora = Date.now()) {
  if (enPausa('NFL_VIENTO')) return 0;
  let n = 0;
  for (const d of planDobles(leer(dir, 10), leerDobles(dir), ahora)) {
    if (!(await enviar(textoDobles(d)))) continue;   // si Telegram falla no se guarda: se reintenta en la próxima vuelta
    const { picks, ...x } = d, msg = msgId();
    guardarDobles(dir, { ...x, enviado: new Date(ahora).toISOString(), ...(msg ? { msg } : {}) }); n++;
  }
  return n;
}

const cuotaPata = (r, c) => (r.estado === 'ganada' ? c : r.estado === 'nula' ? 1 : 0);
/** Resultado de un grupo de dobles (null si queda alguna pata por acabar). Una pata nula vale cuota 1, como en Bet365. */
export function resolverDobles(d, recs) {
  const por = new Map(recs.map((r) => [r.id, r])), patas = [...new Set(d.parejas.flat())].map((id) => por.get(id));
  if (patas.some((r) => !r || r.estado === 'sin_resultado')) return { estado: 'sin_resultado' };
  if (patas.some((r) => !['ganada', 'perdida', 'nula'].includes(r.estado))) return null;
  let g = 0, dev = 0;
  for (const [a, b] of d.parejas) { const q = cuotaPata(por.get(a), d.cuota) * cuotaPata(por.get(b), d.cuota); if (q > 1) g++; dev += q * d.importe; }
  const apostado = d.parejas.length * d.importe, r2 = (x) => Math.round(x * 100) / 100;
  return { estado: 'liquidada', aciertos: g, apostado: r2(apostado), beneficio: r2(dev - apostado) };
}
const eu = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${eur(Math.abs(x))}`;
export const textoResultadoDobles = (d) => `${d.beneficio > 0 ? '✅' : d.beneficio < 0 ? '❌' : '↩️'} <b>DOBLES DEL VIENTO NFL</b>\n${d.aciertos} de ${d.parejas.length} acertadas\n<b>${eu(d.beneficio)}</b> con ${eur(d.apostado)} apostados (a cuota ${c2(d.cuota)} por partido)`;
/** Liquida los grupos cuyas patas ya han terminado y responde al mensaje original. Devuelve cuántos. */
export async function liquidarDobles(dir, enviar, ahora = new Date()) {
  const ds = leerDobles(dir).filter((d) => d.estado === 'pendiente'); if (!ds.length) return 0;
  const recs = leer(dir); let n = 0;
  for (const d of ds) {
    const x = resolverDobles(d, recs); if (!x) continue;
    Object.assign(d, x, { liquidado: ahora.toISOString() });
    if (x.estado === 'liquidada' && !(await enviar(textoResultadoDobles(d), d.msg ? { responder: d.msg } : undefined))) continue;
    guardarDobles(dir, d); n++;
  }
  return n;
}
/** Línea para el resumen del día (vacía si aún no hay dobles liquidadas hasta ese día). */
export function lineaDobles(dir, dia) {
  const ds = leerDobles(dir).filter((d) => d.estado === 'liquidada' && diaMadrid(d.liquidado) <= dia); if (!ds.length) return '';
  const s = (k) => Math.round(ds.reduce((a, d) => a + d[k], 0) * 100) / 100;
  return `🔗 <b>Dobles del viento (extra, aparte del balance):</b> ${s('aciertos')} de ${ds.reduce((a, d) => a + d.parejas.length, 0)} acertadas · ${eu(s('beneficio'))} sobre ${eur(s('apostado'))}`;
}
