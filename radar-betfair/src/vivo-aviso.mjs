#!/usr/bin/env node
// Aviso a Telegram de «universitario EN DIRECTO: lo que la línea viva aún no cuenta» (Más o Menos puntos, minutos 10, descanso y 30).
// Examen del 2/01/2027 (scripts/comite/ncaab_vivo/PROTOCOLO.md): 1.341 apuestas a precio real de Kalshi, +7,2 %, z 3,3, repetido aparte desde cero.
// Solo el 5 % de señales más fuertes, elegido con líneas de casas de 2007-21: +8,9 % en 3.581, y +5,7 % con medio punto peor. Activado por la autorización general del usuario.
// Lo llama ncaab_vivo/vivo.py en cuanto ve uno. Uso: node src/vivo-aviso.mjs <dir datos> <libro> [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { dondeNcaab, enCasaNcaab } from './donde.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

export const EST = 'NCAAB_VIVO', CADUCA_MIN = 6;
/** Aciertos prudentes: los de las casas de 2007-21 (58, 64 y 70 de cada 100), por debajo de los de Kalshi (62, 67 y 73). Las mínimas dejan un 3-4 %. */
export const ESCALERA = [{ puntos: 2, cuotaMin: 1.65, acierto: 63 }, { puntos: 0, cuotaMin: 1.83, acierto: 57 }, { puntos: 4, cuotaMin: 1.5, acierto: 69 }];
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hora = (t) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)), nombre = (e) => e?.nom || e?.loc || '¿?';
/** Cuota real en Kalshi (con comisión) entre sus dos líneas vecinas; null fuera de la escalera. s = 1 Más, -1 Menos. */
export function cuotaKalshi(kalshi, linea, s) {
  const x = (kalshi || []).map(([l, y, n]) => [l, s > 0 ? y : n]).filter(([l, c]) => l && c > 0 && c < 1).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < x.length; i++) { const [a, p] = x[i - 1], [b, q] = x[i]; if (a <= linea && linea <= b && b > a) { const c = p + ((linea - a) / (b - a)) * (q - p); return Math.round(100 / (c + 0.07 * c * (1 - c))) / 100; } }
  return null;
}
export function preparar(p) {
  if (!(p.total > 0) || ![1, -1].includes(p.s)) return null;
  const base = Math.round(p.total - 0.5) + 0.5, pel = ESCALERA.map((e) => { const linea = base - p.s * e.puntos; return { ...e, linea, mercado: cuotaKalshi(p.kalshi, linea, p.s) }; });
  return { p, base, pel, elegida: pel.find((e) => e.mercado == null || e.mercado >= e.cuotaMin) || pel[0] };
}
export function texto(a, importe, num = null) {
  const { p, elegida: m, pel } = a, mas = p.s > 0, L = mas ? 'Más' : 'Menos', resto = pel.filter((e) => e !== m), fase = p.m === 20 ? 'están en el descanso' : `${p.m === 10 ? 'primera' : 'segunda'} parte`;
  return `🚨⚡🚨 <b>APUESTA CON DINERO · EN DIRECTO</b> 🚨⚡🚨\n━━━━━━━━━━━━━━━━\n⏱️ <b>ENTRA YA: ${fase}</b>\n⏳ Vale hasta las <b>${hora(p.t * 1000 + CADUCA_MIN * 60e3)}</b> (hora España). Después, déjala.\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n🏀 <b>${esc(nombre(p.visitante))} @ ${esc(nombre(p.local))}</b>\nBaloncesto universitario de EE. UU. (NCAAB) · van ${p.ahora} puntos\n\n` +
    `🎯 <b>${L.toUpperCase()} de ${coma(m.linea)} puntos</b> en todo el partido · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(EST)})` : ''}\n✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    dondeNcaab(p, `En directo → Baloncesto → NCAAB → partido → ${m.puntos ? 'Totales alternativos' : 'Total de puntos'}`, m.cuotaMin) +
    `Si te dan una línea más ${mas ? 'baja' : 'alta'} con esa cuota, mejor. Más ${mas ? 'alta' : 'baja'}, no.\n\n` +
    `<b>¿No está o no llega?</b> Prueba, en este orden:\n${resto.map((e, i) => `${i + 2}ª <b>${L} de ${coma(e.linea)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n` +
    `👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n\n💡 Por qué: ${mas ? 'por el ritmo y las faltas que llevan, quedan más puntos de los que espera la casa' : 'por el ritmo y las faltas que llevan, quedan menos puntos de los que espera la casa'}. El marcador aún no lo refleja.`;
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a;
  return { id: `ncaab-${p.id}-vivo`, tipo: 'vivo', enviado: ahora.toISOString(), inicio: new Date(p.inicio || p.t * 1000 - 50 * 60e3).toISOString(), partido: `${nombre(p.visitante)} @ ${nombre(p.local)}`,
    seleccion: `${p.s > 0 ? 'Más' : 'Menos'} de ${coma(m.linea)} puntos (en directo)`, cuota: m.cuotaMin, importe, estado: 'pendiente', ...(m.mercado ? { mercado: m.mercado } : {}), casa: enCasaNcaab(p), minuto: p.m, senal: p.E,
    resolver: { evento: String(p.id), linea: m.linea, lado: p.s > 0 ? 'OVER' : 'UNDER', otras: pel.filter((e) => e !== m).map((e) => e.linea) } };
}
/** ¿Ya hay otra apuesta con dinero en este partido? Una por partido: las reglas de árbitros, pista y descanso mandan. */
export const ocupado = (xs, id) => xs.some((r) => !r.papel && r.importe > 0 && ['ncaab', 'pista', 'descanso', 'vivo'].includes(r.tipo) && String(r.resolver?.evento) === String(id));
export async function avisar(dir, libro, { ahora = new Date(), enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar, pausa = enPausa(EST) } = {}) {
  const f = path.join(dir, 'picks_vivo.jsonl'); if (!fs.existsSync(f)) return 0;
  const xs = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((p) => prueba || ahora - p.t * 1000 < 3 * 60e3);
  if (!xs.length) return 0;
  const previos = leer(libro, 4), hechos = new Set(previos.map((r) => r.id)); let n = 0;
  for (const p of xs) {
    const a = preparar(p); if (!a) { log(`sin línea: ${p.nombre}`); continue; }
    const importe = stakeValor(EST, 0, a.elegida.cuotaMin), r = ficha(a, pausa ? 0 : importe, ahora); if (hechos.has(r.id)) continue; hechos.add(r.id);
    const fuera = ocupado(previos, p.id) ? 'ya hay otra apuesta en el partido' : '';
    if (pausa || fuera) { if (!prueba) anotar(libro, [{ ...r, importe: 0, papel: true, ...(fuera ? { fuera } : {}) }]); log(`solo papel (${fuera || 'en pausa'}): ${p.nombre}`); continue; }
    const num = siguienteNumero(libro, ahora), t = texto(a, importe, num);
    if (prueba) { log(t.replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
    if (!(await enviar(t, { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
    anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
  }
  if (!prueba) sinc(libro, 'Picks NCAAB (en directo)');
  log(`en directo NCAAB: ${n} avisos`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { cargarSalud(process.argv[3] || 'registro'); avisar(process.argv[2] || 'datos', process.argv[3] || 'registro', { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
