#!/usr/bin/env node
// Aviso a Telegram del PAGO ANTICIPADO CUBIERTO (Bet365 «2 goles de ventaja» + en contra en Betfair). Aprobado el 25/12/2026:
// scripts/comite/exploracion_8dic/RESULTADOS.md (n 1.376, EV +3,2 %, real +7,3 %, z 3,09 con comisión del 5 %) y activado por el usuario ese día.
// Lee la última foto de precios de pago-anticipado.mjs. El aviso lleva la cuota mínima de Bet365 y la máxima de Betfair: solo se entra si se cumplen las dos
// a la vez, así que una cuota desfasada de la foto no cuesta dinero. Las pérdidas pequeñas son lo normal: no cuenta en el porcentaje de aciertos.
// Uso: node src/cubierto-aviso.mjs <dir de fotos> <libro de picks> [--prueba]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matched, pnl, clave, REGLA2 } from './pago-anticipado.mjs';
import { cuando } from './nfl-viento.mjs';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { pausaManual } from './plan.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';

export const IMPORTE = 100, CUOTA_MAX = 12, MARGEN_MIN = 20, FOTO_MAX_H = 3;
const C = REGLA2.comision;
const c2 = (x) => Number(x).toFixed(2).replace('.', ','), esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Escalones de cuota de Betfair: el mayor que no pasa de x. */
const PASOS = [[2, 0.01], [3, 0.02], [4, 0.05], [6, 0.1], [10, 0.2], [20, 0.5]];
export function escalon(x) {
  let base = 1; for (const [hasta, p] of PASOS) { if (x < hasta) return Math.round((base + Math.floor((x - base) / p + 1e-9) * p) * 100) / 100; base = hasta; }
  return 20;
}
/** Cuota máxima en contra con la que la apuesta sigue valiendo ≥ 1 % (comisión del 5 % incluida), en escalones de Betfair. */
export const layMax = (b, p) => { const d = 1 + REGLA2.ev - p * b; return d > 0 ? escalon(C + b * (1 - C) / d) : null; };
/** Filas de la última foto que cumplen la regla: las que se apuntaron con cuota fresca (cand2/cand6) y siguen cumpliéndola con el precio de ahora. */
export function elegibles(filas, partidos, { ahora = Date.now() } = {}) {
  return filas.filter((f) => {
    const p = partidos[clave(f)], visto = f.candidato2 || f.candidato6 || p?.cand2?.[f.lado] || p?.cand6?.[f.lado];
    return visto && f.lay > 1 && f.p_promo > 0 && f.b365 < CUOTA_MAX && f.ev5 >= REGLA2.ev && f.ql5 <= REGLA2.qlMax && layMax(f.b365, f.p_promo) >= f.lay
      && Date.parse(f.inicio) - ahora > MARGEN_MIN * 60e3 && ahora - Date.parse(f.t) < FOTO_MAX_H * 3600e3;
  }).sort((a, b) => b.ev5 - a.ev5);
}
export function ficha(f, ahora = new Date()) {
  const m = matched(f.b365, f.lay, C);
  return { id: `cub-${f.div}-${`${f.local}-${f.visitante}`.replace(/[^A-Za-z0-9-]+/g, '_')}-${f.lado}-${f.fecha}`, tipo: 'cubierto', enviado: ahora.toISOString(), inicio: f.inicio, partido: `${f.local} – ${f.visitante}`,
    seleccion: `${f.equipo}: a favor en Bet365 (≥ ${c2(f.b365)}) y en contra en Betfair (≤ ${c2(layMax(f.b365, f.p_promo))})`, cuota: f.b365, importe: IMPORTE, estado: 'pendiente',
    resolver: { div: f.div, local: f.local, visitante: f.visitante, lado: f.lado, lay: f.lay, lay_max: layMax(f.b365, f.p_promo), en_contra: Math.round(m.lay_stake * IMPORTE * 100) / 100, ev: f.ev5 } };
}
/** Neto en euros de las dos apuestas juntas con el resultado de ESPN (comisión del 5 %). */
export function netoCubierto(r, res) {
  const { lado, lay } = r.resolver, [l, v] = res.marcador, gana = lado === 'H' ? l > v : v > l, dos = res.dos_arriba[lado] != null;
  return { neto: Math.round(pnl({ b365: r.cuota, lay }, { gana, dos_arriba: dos }, C).matched * r.importe * 100) / 100, premio: dos && !gana, gana, dos };
}
export function textoAviso(f, num = null, ahora = Date.now()) {
  const c = cuando(f.inicio, ahora), max = layMax(f.b365, f.p_promo), eq = esc(f.equipo), m = matched(f.b365, max, C), ls = m.lay_stake * IMPORTE;
  const precios = [...new Set([max, escalon(max - 0.001), escalon(escalon(max - 0.001) - 0.001)])].filter((x) => x > 1.01);
  const normal = matched(f.b365, f.lay, C).ql * IMPORTE;
  return `💰💰 <b>APUESTA CON DINERO · PAGO ANTICIPADO CUBIERTO</b>\n━━━━━━━━━━━━━━━━\n` +
    `📅 <b>${c.fecha} · ${c.hora}</b> (hora España)\n⏳ <b>${c.falta}</b> · PREPARTIDO, <u>no es en directo</u>\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n⚽ <b>${esc(f.local)} – ${esc(f.visitante)}</b> (${esc(f.liga)})\n\n` +
    `<b>MIRA PRIMERO LAS TRES COSAS:</b>\n1. En Bet365 sale el icono <b>«Pago anticipado»</b> en este partido.\n2. Bet365 paga <b>${c2(f.b365)} o más</b> por ${eq}.\n3. En Betfair, «en contra» de ${eq} está a <b>${c2(max)} o menos</b>.\nSi falla una, no apuestes.\n\n` +
    `<b>HAZ LAS DOS APUESTAS SEGUIDAS:</b>\n🟢 <b>Bet365</b> → Resultado final → <b>gana ${eq}</b> → <b>${IMPORTE} €</b>\n` +
    `🟡 <b>Betfair Exchange</b> → Cuotas de partido → <b>${eq}, EN CONTRA</b> (botón rosa) → importe según la cuota:\n` +
    precios.map((x) => `    · a ${c2(x)} → <b>${c2(matched(f.b365, x, C).lay_stake * IMPORTE)} €</b>`).join('\n') +
    `\n    Betfair te retiene hasta ${Math.round(ls * (max - 1))} €.\n\n` +
    `📉 Lo normal: ${normal < 0 ? `pierdes unos <b>${c2(-normal)} €</b> entre las dos` : 'quedas más o menos en paz'}.\n🎉 Si ${eq} se pone 2 goles arriba y luego NO gana: cobras en las dos, unos <b>+${Math.round(normal + f.b365 * IMPORTE)} €</b> (unas ${Math.max(1, Math.round(f.p_promo * 100))} de cada 100 veces).\n` +
    `⚠️ Nunca hagas solo una de las dos. No canceles ni cierres nada durante el partido.`;
}
export async function avisar(dir, libro, { ahora = new Date(), enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar } = {}) {
  if (pausaManual('PAGO_CUBIERTO')) { log('pago anticipado cubierto: en pausa'); return 0; }
  const partidos = JSON.parse(fs.readFileSync(path.join(dir, 'partidos.json'), 'utf8')), fd = path.join(dir, 'fotos'), ult = fs.readdirSync(fd).filter((x) => x.endsWith('.jsonl')).sort().pop();
  if (!ult) return 0;
  const todas = fs.readFileSync(path.join(fd, ult), 'utf8').trim().split('\n').map((x) => JSON.parse(x)), ultimas = {};
  for (const f of todas) { const k = `${clave(f)}|${f.lado}`; if (!ultimas[k] || f.t >= ultimas[k].t) ultimas[k] = f; }
  const xs = elegibles(Object.values(ultimas), partidos, { ahora: ahora.getTime() });
  if (!prueba) sinc(libro, 'Libro de picks');
  let n = 0;
  for (const f of xs) {
    const r = ficha(f, ahora); if (leer(libro).some((x) => x.id === r.id)) continue;
    const txt = textoAviso(f, siguienteNumero(libro, ahora), ahora.getTime());
    if (prueba) { log(txt + '\n'); n++; continue; }
    if (!(await enviar(txt))) { log(`Telegram no respondió: ${r.id} se reintenta en la próxima foto`); break; }
    anotar(libro, [r]); marcarMensaje(libro, r.id, id()); sinc(libro, `Pick ${r.id}`); n++;
  }
  log(`pago anticipado cubierto: ${xs.length} que cumplen · ${n} avisos nuevos`);
  return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) avisar(process.argv[2] || 'reg', process.argv[3] || 'registro', { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; });
