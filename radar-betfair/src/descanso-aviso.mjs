#!/usr/bin/env node
// Aviso a Telegram de «NCAAB al descanso: trío que pita mucho + ritmo alto → MÁS puntos», EN DIRECTO (entre las dos partes).
// Estudio: scripts/comite/basket_vivo (anexo del 26/12/2026). 1.093 apuestas con líneas de casas 2008-21 (+15 / +11 / +7 % por épocas)
// y 169 a precio real de Kalshi 2025-26 (+18,3 %, z 2,57). Repetido aparte con un modelo de 5 variables: +13,1 % (n 198).
// Activado por el usuario el 26/12/2026.
// Lo llama ncaab_descanso/descanso.py en cuanto ve un descanso que cumple. Uso: node src/descanso-aviso.mjs <dir datos> <libro> [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { dondeNcaab, enCasaNcaab } from './donde.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

export const EST = 'NCAAB_DESCANSO', CADUCA_MIN = 10;
/** De más segura a menos. Acierto prudente: el 70 % de la ventaja medida (ciego + Kalshi, 796 partidos). La mínima deja un 3 %. */
export const ESCALERA = [{ puntos: 4, cuotaMin: 1.49, acierto: 69 }, { puntos: 2, cuotaMin: 1.63, acierto: 63 }, { puntos: 0, cuotaMin: 1.86, acierto: 55 }];
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hora = (t) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)), nombre = (e) => e?.nom || e?.loc || '¿?';
export function preparar(p) {
  if (!(p.total > 0)) return null;
  const base = Math.ceil(p.total - 0.5) + 0.5;   // línea a ,5 y nunca por debajo de la del mercado: es un «Más»
  const pel = ESCALERA.map((e) => ({ ...e, linea: base - e.puntos })); return { p, base, pel, elegida: pel[0] };
}
export function texto(a, importe, num = null) {
  const { p, pel } = a, m = pel[0];
  return `🚨⏸️🚨 <b>APUESTA CON DINERO · DESCANSO</b> 🚨⏸️🚨\n━━━━━━━━━━━━━━━━\n⏱️ <b>EN DIRECTO: están en el descanso</b>\n⏳ Vale hasta las <b>${hora(p.t * 1000 + CADUCA_MIN * 60e3)}</b> (hora España). Después, déjala.\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n🏀 <b>${esc(nombre(p.visitante))} @ ${esc(nombre(p.local))}</b>\nBaloncesto universitario de EE. UU. (NCAAB) · van ${p.ph + p.pa} puntos\n\n` +
    `🎯 <b>MÁS de ${coma(m.linea)} puntos</b> en todo el partido · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(EST)})` : ''}\n✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    dondeNcaab(p, 'En directo → Baloncesto → NCAAB → partido → Totales alternativos', m.cuotaMin) +
    `Si te dan una línea más baja con esa cuota, mejor. Más alta, no.\n\n` +
    `<b>¿No está o no llega?</b> Prueba, en este orden:\n${pel.slice(1).map((e, i) => `${i + 2}ª <b>Más de ${coma(e.linea)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n` +
    `👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n\n💡 Por qué: se está jugando muy rápido y este trío de árbitros pita muchas faltas. El marcador aún no lo refleja.`;
}
/** Cuota real de «Más de `linea`» en Kalshi al avisar (con comisión), entre sus dos líneas vecinas; null fuera de la escalera. */
export function cuotaMas(kalshi, linea) {
  const x = (kalshi || []).filter(([l, y]) => l && y > 0 && y < 1).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < x.length; i++) { const [a, p] = x[i - 1], [b, q] = x[i]; if (a <= linea && linea <= b && b > a) { const c = p + ((linea - a) / (b - a)) * (q - p); return Math.round(1000 / (c + 0.07 * c * (1 - c))) / 1000; } }
  return null;
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a;
  return { id: `ncaab-${p.id}-descanso`, tipo: 'descanso', enviado: ahora.toISOString(), inicio: new Date(p.inicio || p.t * 1000 - 50 * 60e3).toISOString(), partido: `${nombre(p.visitante)} @ ${nombre(p.local)}`,
    seleccion: `Más de ${coma(m.linea)} puntos (descanso)`, cuota: m.cuotaMin, importe, estado: 'pendiente', ...(cuotaMas(p.kalshi, m.linea) ? { mercado: cuotaMas(p.kalshi, m.linea) } : {}), casa: enCasaNcaab(p), resolver: { evento: String(p.id), linea: m.linea, lado: 'OVER', dif: Math.abs(p.ph - p.pa), otras: pel.slice(1).map((e) => e.linea) } };
}
export async function avisar(dir, libro, { ahora = new Date(), enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar, pausa = enPausa(EST) } = {}) {
  const f = path.join(dir, 'picks_descanso.jsonl'); if (!fs.existsSync(f)) return 0;
  const xs = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((p) => prueba || ahora - p.t * 1000 < 4 * 60e3);
  if (!xs.length) return 0;
  const previos = leer(libro, 4), hechos = new Set(previos.map((r) => r.id)); let n = 0;
  for (const p of xs) {
    const a = preparar(p); if (!a) { log(`sin línea: ${p.nombre}`); continue; }
    const importe = stakeValor(EST, 0, a.elegida.cuotaMin), r = ficha(a, pausa ? 0 : importe, ahora); if (hechos.has(r.id)) continue; hechos.add(r.id);
    const doble = previos.some((x) => x.tipo === 'vivo' && !x.papel && x.importe > 0 && String(x.resolver?.evento) === String(p.id));   // una apuesta por partido
    if (pausa || doble) { if (!prueba) anotar(libro, [{ ...r, importe: 0, papel: true, ...(doble ? { fuera: 'ya hay apuesta en directo en el partido' } : {}) }]); continue; }
    const num = siguienteNumero(libro, ahora), t = texto(a, importe, num);
    if (prueba) { log(t.replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
    if (!(await enviar(t, { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
    anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
  }
  if (!prueba) sinc(libro, 'Picks NCAAB (descanso)');
  log(`descanso NCAAB: ${n} avisos`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { cargarSalud(process.argv[3] || 'registro'); avisar(process.argv[2] || 'datos', process.argv[3] || 'registro', { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
