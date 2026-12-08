#!/usr/bin/env node
// Auditoría de los picks REALES (rama registro-picks) para el comité mensual: resultado por tipo a la cuota mínima,
// ligas del directo que van mal (para vigilarlas, no se quitan solas) y, con el precio de Smarkets guardado en cada aviso
// desde el 6/12, en qué parte de los avisos el mercado pagaba la cuota mínima («apostables») y cómo les fue.
// Uso: node src/auditoria-real.mjs <carpeta registro> [días=30] [sin-telegram]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enviarTelegram } from './envio.mjs';

export function leer(dir) {
  const out = [], base = path.join(dir, 'picks'); if (!fs.existsSync(base)) return out;
  for (const d of fs.readdirSync(base)) for (const f of fs.readdirSync(path.join(base, d))) {
    try { out.push(JSON.parse(fs.readFileSync(path.join(base, d, f), 'utf8'))); } catch {}
  }
  return out;
}
const cerr = (r) => r.estado === 'ganada' || r.estado === 'perdida';
const ret = (r, q = r.cuota) => (r.estado === 'ganada' ? q - 1 : -1);
const roi = (rs, q) => rs.length ? 100 * rs.reduce((s, r) => s + ret(r, q?.(r)), 0) / rs.length : NaN;
const pc = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1).replace('.', ',')} %`;
export function auditoria(picks, dias = 30, ahora = Date.now()) {
  const rs = picks.filter((r) => cerr(r) && ahora - Date.parse(r.enviado) < dias * 86400e3);
  const l = [`📋 <b>AUDITORÍA DE TUS PICKS REALES</b> (últimos ${dias} días)`, ''];
  if (!rs.length) return [...l, 'Aún no hay picks cerrados en este periodo.'].join('\n');
  const tipos = [...new Set(rs.map((r) => r.tipo))].sort();
  for (const t of tipos) { const x = rs.filter((r) => r.tipo === t); l.push(`• ${t}: ${x.filter((r) => r.estado === 'ganada').length}/${x.length} ganados · ${pc(roi(x))} a la cuota mínima`); }
  const dir = rs.filter((r) => r.tipo === 'directo');
  if (dir.length) {
    const por = {}; for (const r of dir) (por[r.resolver?.liga || '?'] ||= []).push(r);
    const malas = Object.entries(por).filter(([, x]) => x.length >= 8 && roi(x) < -25).map(([k, x]) => `${k} (${x.length} picks, ${pc(roi(x))})`);
    l.push('', malas.length ? `⚠️ Ligas del directo a vigilar: ${malas.join(' · ')}` : 'Ninguna liga del directo va claramente mal (mínimo 8 picks para juzgar).');
    const sm = dir.filter((r) => r.smarkets?.cuota);
    if (sm.length) {
      const ap = sm.filter((r) => r.smarkets.cuota >= r.cuota);
      l.push('', `📈 Precio de mercado (Smarkets) en ${sm.length} avisos: el mercado pagaba la cuota mínima en <b>${ap.length}</b> (${Math.round(100 * ap.length / sm.length)} %).`,
        ap.length ? `Esos avisos «apostables»: ${pc(roi(ap))} a la cuota mínima y ${pc(roi(ap, (r) => r.smarkets.cuotaNeta))} al precio de mercado.` : '',
        'Esta proporción sustituye a la suposición del calendario (1 de cada 3,5) cuando haya 50 avisos o más.');
      // Papel: ¿el mercado se pasa con el 3.er gol? Si «Menos de 2,5» al precio de mercado gana a ciegas, el comité lo verá aquí.
      const um = sm.filter((r) => r.smarkets.cuotaMenosNeta);
      if (um.length) l.push(`🧪 Papel (sin dinero): Más de 2,5 al precio de mercado ${pc(roi(sm, (r) => r.smarkets.cuotaNeta))} (${sm.length}) · Menos de 2,5 al precio de mercado ${pc(roi(um.map((r) => ({ ...r, estado: r.estado === 'ganada' ? 'perdida' : r.estado === 'perdida' ? 'ganada' : r.estado })), (r) => r.smarkets.cuotaMenosNeta))} (${um.length}). Se decide con 80 o más.`);
    } else l.push('', 'Todavía no hay avisos con precio de mercado guardado (empezó el 6/12).');
  }
  return l.filter((x) => x !== '').join('\n');
}
async function main() {
  const [, , dir, dias = '30', modo] = process.argv;
  const t = auditoria(leer(dir), Number(dias)); console.log(t);
  if (modo !== 'sin-telegram') await enviarTelegram(t);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
