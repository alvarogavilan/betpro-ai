#!/usr/bin/env node
// Aviso a Telegram de «NCAAB: pista neutral donde siempre se anota menos de lo que dice la línea → MENOS puntos», ANTES del partido.
// Regla aprobada el 26/12/2026 (scripts/comite/ncaab_memoria: 891 apuestas 2007-26, 59,2 %, +12,6 %, z 4,0). Activada por el usuario el 26/12/2026.
// Lo llama papel_ncaab_arbitros.py. Uso: node src/pista-aviso.mjs <dir datos> <libro> [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { minBetfair } from './nfl-viento.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

export const EST = 'NCAAB_PISTA';
/** Peldaños: primero el más seguro. */
export const ESCALERA = [{ puntos: 4, cuotaMin: 1.6, acierto: 64 }, { puntos: 2, cuotaMin: 1.72, acierto: 59 }, { puntos: 0, cuotaMin: 1.87, acierto: 55 }];   // 26/12: acierto PRUDENTE del auditor (el histórico es 68/63/59) y mínimas para ganar ~2 % con él
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nombre = (e) => e?.nom || '¿?';
const cuando = (t) => { const s = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)); return s[0].toUpperCase() + s.slice(1); };
export function preparar(p) {
  const L = p.linea_pre?.total; if (!(L > 0)) return null;
  const base = Math.floor(L - 0.5) + 0.5;   // línea a ,5 y nunca por encima de la del mercado
  const pel = ESCALERA.map((e) => ({ ...e, linea: base + e.puntos })); return { p, base, pel, elegida: pel[0] };
}
export function texto(a, importe, num = null) {
  const { p, pel } = a, m = pel[0];
  return `🚨🏟️🚨 <b>APUESTA CON DINERO · LA PISTA</b> 🚨🏟️🚨\n━━━━━━━━━━━━━━━━\n🕐 <b>Antes del partido</b>\n📅 <b>${cuando(p.inicio)}</b> (hora España)\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n🏀 <b>${esc(nombre(p.visitante))} @ ${esc(nombre(p.local))}</b>\nBaloncesto universitario de EE. UU. (NCAAB) · ${esc(p.pista || 'pista neutral')}${p.ciudad ? `, ${esc(p.ciudad)}` : ''}\n\n` +
    `🎯 <b>MENOS de ${coma(m.linea)} puntos</b> · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(EST)})` : ''}\n✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    `<b>DÓNDE</b>\n🟢 <b>Bet365</b> → Baloncesto → NCAAB → partido → Totales alternativos\n🟡 Betfair Exchange, solo si lo tiene: a ${minBetfair(m.cuotaMin)} o más\nSi te dan una línea más alta con esa cuota, mejor. Más baja, no.\n\n` +
    `<b>¿No está o no llega?</b> Prueba, en este orden:\n${pel.slice(1).map((e, i) => `${i + 2}ª <b>Menos de ${coma(e.linea)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n` +
    `👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n\n🏟️ Por qué: en esta pista se anota menos de lo que espera la casa, por el fondo tras los aros y la luz.`;
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a;
  return { id: `ncaab-${p.id}-pista`, tipo: 'pista', enviado: ahora.toISOString(), inicio: new Date(p.inicio).toISOString(), partido: `${nombre(p.visitante)} @ ${nombre(p.local)}`,
    seleccion: `Menos de ${coma(m.linea)} puntos (pista)`, cuota: m.cuotaMin, importe, estado: 'pendiente', resolver: { evento: String(p.id), linea: m.linea, otras: pel.slice(1).map((e) => e.linea) } };
}
export async function avisar(dir, libro, { ahora = new Date(), enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar, pausa = enPausa(EST) } = {}) {
  const f = path.join(dir, 'picks_pista.jsonl'); if (!fs.existsSync(f)) return 0;
  const xs = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((p) => prueba || Date.parse(p.inicio) - ahora > 5 * 60e3);
  if (!xs.length) return 0;
  const hechos = new Set(leer(libro, 4).map((r) => r.id)); let n = 0;
  for (const p of xs) {
    const a = preparar(p); if (!a) continue;
    const importe = stakeValor(EST, 0, a.elegida.cuotaMin), r = ficha(a, pausa ? 0 : importe, ahora); if (hechos.has(r.id)) continue; hechos.add(r.id);
    if (prueba) { log(texto(a, importe, 1).replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
    if (pausa) { anotar(libro, [{ ...r, papel: true }]); log(`en papel: ${r.partido} · ${r.seleccion}`); continue; }
    const num = siguienteNumero(libro, ahora);
    if (!(await enviar(texto(a, importe, num), { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
    anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
  }
  if (!prueba) sinc(libro, 'Picks NCAAB (pista)');
  log(`pista neutral NCAAB: ${n} avisos`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { cargarSalud(process.argv[3] || 'registro'); avisar(process.argv[2] || 'datos', process.argv[3] || 'registro', { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
