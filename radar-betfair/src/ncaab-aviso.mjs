#!/usr/bin/env node
// Aviso a Telegram de «NCAAB: trío arbitral que pita poco → MENOS puntos», EN DIRECTO (primeros 4 minutos).
// Regla aprobada el 25/12/2026 (scripts/comite/ncaab_arbitros: 3.085 apuestas 2018-26, +6,3 %, z 3,73) y activada ese día por el usuario, a cualquier hora.
// La línea de referencia es la del MERCADO EN DIRECTO, no la de antes del partido: con 2-4 minutos jugados ya se ha movido con el marcador.
// Lo llama papel_ncaab_arbitros.py en cuanto ve un partido que cumple. Uso: node src/ncaab-aviso.mjs <dir datos> <libro> [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { dondeNcaab, enCasaNcaab } from './donde.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

export const EST = 'NCAAB_ARBITROS', CADUCA_MIN = 5;
/** Tope de hándicap (2/01/2027): con el favorito a 18 puntos o más la fórmula entraba por el favorito y no por los árbitros.
 *  1.222 apuestas de 2018-26 a −1,4 % (las demás, 1.863 a +8,9 %) y 5-8 en los avisos reales: esos partidos van solo en papel (ncaab_arbitros/desiguales.py). */
export const MAX_HANDICAP = 18;
/** Los 10 árbitros que sostienen la regla (2/01/2027, ncaab_arbitros/lista.py): los de más ganancia acumulada en los avisos desde dic-2018.
 *  Con alguno de ellos +17,9 % (n 548, 2021-26, eligiéndolos siempre con lo anterior) y +7,6 % en el examen de 2011-18 (n 646, 8 de 8 temporadas en verde);
 *  sin ninguno, +1,9 % y +1,8 %. Con dinero solo van los que llevan uno; la lista se rehace cada noviembre. */
export const LISTA = new Set(['Adam Vandenburgh', "Brian O'Connell", 'Jeff Clark', 'Kipp Kissinger', 'Michael Palau', 'Mikerlange Fleury', 'Nathan Farrell', 'Roger Ayers', 'Ted Valentine', 'Tony Chiazza']);
export const deLista = (p) => (p.refs || []).map((x) => String(x).split(/\s+/).join(' ').trim()).filter((x) => LISTA.has(x));
/** Orden de los peldaños (2/01/2027): primero 2 puntos de margen. Con 4 puntos y 1,57 se ganaba la mitad (+4,3 % frente a +7,1 %) y la peor racha no era mejor.
 *  Aciertos prudentes: por debajo de lo medido con árbitro de la lista (68, 63 y 71 de cada 100 en 2021-26; 61, 58 y 66 en 2011-18). */
export const ESCALERA = [{ puntos: 2, cuotaMin: 1.7, acierto: 63 }, { puntos: 0, cuotaMin: 1.87, acierto: 58 }, { puntos: 4, cuotaMin: 1.6, acierto: 66 }];
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const medio = (x) => Math.round(x - 0.5) + 0.5;   // las líneas se redondean a ,5: sin empates posibles
/** Escalera de Kalshi en ese momento: [{linea, p}] con p = precio medio del Menos. */
const escala = (p) => (p.mercados || []).filter((m) => m.f === 'kalshi' && m.linea && m.no_ask > 0 && m.no_ask < 1).sort((a, b) => a.linea - b.linea);
const inter = (xs, x) => { for (let i = 1; i < xs.length; i++) { const [a, b] = [xs[i - 1], xs[i]]; if (x >= a[0] && x <= b[0] && b[0] > a[0]) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); } return null; };
/** Línea del mercado ahora: la justa de Kalshi; si no, la que da ESPN en directo; si no, la previa más lo que el marcador se ha salido de su ritmo. */
export function lineaAhora(p) {
  const k = escala(p).filter((m) => m.yes_ask > 0).map((m) => [(m.no_ask + 1 - m.yes_ask) / 2, m.linea]).sort((a, b) => a[0] - b[0]), justa = k.length > 2 ? inter(k, 0.5) : null;
  const pre = p.linea_pre?.total ?? p.linea; if (!(pre > 0)) return null;
  const ritmo = pre + (p.marcador || []).reduce((s, x) => s + (Number(x) || 0), 0) - pre * (p.min || 0) / 40;
  const x = justa != null && Math.abs(justa - ritmo) <= 5 ? justa : p.linea_vivo?.total ?? ritmo;
  return medio(x);
}
/** Cuota neta de Kalshi (comisión incluida) para «Menos de linea» en el momento del aviso; null si no hay. */
export function cuotaMercado(p, linea) { const c = inter(escala(p).map((m) => [m.linea, m.no_ask]), linea); return c ? Math.round(100 / (c + 0.07 * c * (1 - c))) / 100 : null; }
export function preparar(p) {
  const base = lineaAhora(p); if (base == null) return null;
  const pel = ESCALERA.map((e) => ({ ...e, linea: base + e.puntos, mercado: cuotaMercado(p, base + e.puntos) }));
  return { p, base, pel, elegida: pel.find((e) => e.mercado == null || e.mercado >= e.cuotaMin) || pel[0] };
}
const hora = (t) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t));
const nombre = (e) => e?.nom || e?.loc || '¿?';
export function texto(a, importe, num = null) {
  const { p, elegida: m, pel } = a, resto = pel.slice(pel.indexOf(m) + 1), L = p.local?.pts ?? p.marcador?.[0], V = p.visitante?.pts ?? p.marcador?.[1];
  return `🚨🏀🚨 <b>APUESTA CON DINERO · ÁRBITROS</b> 🚨🏀🚨\n━━━━━━━━━━━━━━━━\n` +
    `⏱️ <b>EN DIRECTO: ENTRA YA</b>\n⏳ Vale hasta las <b>${hora(p.t * 1000 + CADUCA_MIN * 60e3)}</b> (hora España). Después, déjala.\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n🏀 <b>${esc(nombre(p.visitante))} @ ${esc(nombre(p.local))}</b>\nBaloncesto universitario de EE. UU. (NCAAB) · minuto ${Math.floor(p.min || 0)}, van ${(Number(L) || 0) + (Number(V) || 0)} puntos\n\n` +
    `🎯 <b>MENOS de ${coma(m.linea)} puntos</b> · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(EST)})` : ''}\n` +
    `✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    dondeNcaab(p, `En directo → Baloncesto → NCAAB → partido → ${m.puntos ? 'Totales alternativos' : 'Total de puntos'}`, m.cuotaMin) +
    `Si te dan una línea más alta con esa cuota, mejor. Más baja, no.\n\n` +
    (resto.length ? `<b>¿No está o no llega?</b> Prueba, en este orden:\n${resto.map((e, i) => `${i + 2}ª <b>Menos de ${coma(e.linea)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n` : '') +
    `👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n\n👨‍⚖️ Por qué: este trío de árbitros pita pocas faltas, hay menos tiros libres y salen menos puntos.${deLista(p).length ? ` Pita <b>${deLista(p).map(esc).join(' y ')}</b>, de los 10 que mejor funcionan.` : ''}`;
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a;
  return { id: `ncaab-${p.id}-menos`, tipo: 'ncaab', enviado: ahora.toISOString(), inicio: new Date(p.t * 1000 - (p.min || 0) * 60e3).toISOString(), partido: `${nombre(p.visitante)} @ ${nombre(p.local)}`,
    seleccion: `Menos de ${coma(m.linea)} puntos (árbitros)`, cuota: m.cuotaMin, importe, estado: 'pendiente', ...(m.mercado ? { mercado: m.mercado } : {}), casa: enCasaNcaab(p),
    resolver: { evento: String(p.id), linea: m.linea, otras: pel.filter((e) => e !== m).map((e) => e.linea) } };
}
/** Resultado con el resumen de ESPN del partido. */
export function veredicto(j, R) {
  const c = j?.header?.competitions?.[0]; if (!c) return null;
  const st = c.status?.type?.name || ''; if (/CANCEL|POSTPON|FORFEIT/i.test(st)) return { estado: 'nula', marcador: '', detalle: 'suspendido: se devuelve' };
  if (!c.status?.type?.completed) return null;
  const de = (l) => Number(c.competitors?.find((x) => x.homeAway === l)?.score), h = de('home'), a = de('away'); if (!(h >= 0 && a >= 0 && h + a > 0)) return null;   // en béisbol un equipo puede quedarse a 0
  const tot = h + a, mas = R.lado === 'OVER', e = (l) => (tot === l ? 'nula' : (tot < l) !== mas ? 'ganada' : 'perdida');
  return { estado: e(R.linea), marcador: `${h}-${a}`, detalle: `${tot} puntos (línea ${coma(R.linea)})`, ...(R.otras?.length ? { otras: R.otras.map((l) => ({ linea: l, estado: e(l) })) } : {}) };
}
export async function avisar(dir, libro, { ahora = new Date(), enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar } = {}) {
  const f = path.join(dir, 'picks_af.jsonl'); if (!fs.existsSync(f)) return 0;
  const xs = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((p) => prueba || (ahora - p.t * 1000 < 3 * 60e3));
  if (!xs.length) return 0;
  const hechos = new Set(leer(libro, 4).map((r) => r.id)), pausa = enPausa(EST); let n = 0;
  for (const p of xs) {
    const a = preparar(p); if (!a) { log(`sin línea: ${p.nombre}`); continue; }
    const importe = stakeValor(EST, 0, a.elegida.cuotaMin), r = ficha(a, pausa ? 0 : importe, ahora); if (hechos.has(r.id)) continue; hechos.add(r.id);
    const fuera = Math.abs(p.linea_pre?.sp ?? 0) >= MAX_HANDICAP ? `muy desigual (${p.linea_pre.sp})` : deLista(p).length ? '' : 'sin árbitro de la lista';
    if (fuera) log(`${fuera}, solo papel: ${p.nombre}`);
    if (pausa || fuera) { if (!prueba) anotar(libro, [{ ...r, importe: 0, papel: true, ...(fuera ? { especialista: 'NCAAB_ARBITROS_PAPEL', fuera } : {}) }]); continue; }
    const num = siguienteNumero(libro, ahora), t = texto(a, importe, num);
    if (prueba) { log(t.replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
    if (!(await enviar(t, { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
    anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
  }
  if (!prueba) sinc(libro, 'Picks NCAAB (árbitros)');
  log(`árbitros NCAAB: ${n} avisos`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { cargarSalud(process.argv[3] || 'registro'); avisar(process.argv[2] || 'datos', process.argv[3] || 'registro', { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
