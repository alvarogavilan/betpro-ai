#!/usr/bin/env node
// CLV (cuota de cierre) de los picks de empate: compara la cuota mínima que se mandó con la cuota de CIERRE de Pinnacle
// (la casa afilada) que publica football-data cada semana. Ganar a la cuota de cierre de forma sostenida es la señal
// más fiable de que un método tiene ventaja real, mucho antes de que el balance lo confirme (hacen falta cientos de picks).
// clv = cuota del pick / cuota justa de cierre de Pinnacle − 1 (sin margen). Positivo = el pick era mejor que el cierre.
// Uso: node src/clv.mjs <dir registro> <dir csv football-data>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leer, guardar, sincronizar } from './registro.mjs';
import { libroMd } from './liquidador.mjs';

export function leerCsv(texto) {
  const [cab, ...filas] = texto.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const k = cab.split(',');
  return filas.map((f) => { const v = f.split(','); return Object.fromEntries(k.map((c, i) => [c, v[i]])); });
}
const fechaIso = (d) => { const [dd, mm, yy] = String(d).split('/'); return yy ? `${yy.length === 2 ? '20' + yy : yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : ''; };
const n = (x) => { const v = Number(x); return Number.isFinite(v) && v > 1 ? v : null; };

/** Cuota justa de cierre del empate en Pinnacle (quitando el margen); si no hay Pinnacle, la media del mercado. */
export function justaEmpate(f) {
  for (const [h, d, a] of [['PSCH', 'PSCD', 'PSCA'], ['AvgCH', 'AvgCD', 'AvgCA']]) {
    const H = n(f[h]), D = n(f[d]), A = n(f[a]);
    if (H && D && A) { const s = 1 / H + 1 / D + 1 / A; return { justa: D * s, fuente: h.startsWith('PS') ? 'Pinnacle' : 'media', b365: n(f.B365CD) }; }
  }
  return null;
}

export function calcularClv(recs, filas) {
  const idx = new Map(filas.map((f) => [`${f.Div}|${f.HomeTeam}|${f.AwayTeam}|${fechaIso(f.Date)}`, f]));
  const hechos = [];
  for (const r of recs) {
    if (r.tipo !== 'empate' || r.clv != null || !r.resolver) continue;
    const f = idx.get(`${r.resolver.div}|${r.resolver.local}|${r.resolver.visitante}|${String(r.inicio).slice(0, 10)}`);
    const j = f && justaEmpate(f); if (!j) continue;
    r.clv = Math.round(10000 * (r.cuota / j.justa - 1)) / 10000; r.cierre = { justa: Math.round(1000 * j.justa) / 1000, fuente: j.fuente, b365: j.b365 };
    hechos.push(r);
  }
  return hechos;
}

async function main() {
  const [dir, csvDir] = process.argv.slice(2);
  const filas = fs.readdirSync(csvDir).filter((f) => f.endsWith('.csv')).flatMap((f) => { try { return leerCsv(fs.readFileSync(path.join(csvDir, f), 'latin1')); } catch { return []; } });
  const hechos = calcularClv(leer(dir), filas);
  for (const r of hechos) guardar(r);
  console.log(`CLV calculado para ${hechos.length} picks de empate`);
  if (hechos.length) { fs.writeFileSync(path.join(dir, 'README.md'), libroMd(leer(dir))); }
  if (hechos.length) sincronizar(dir, 'CLV de los empates (cierre de Pinnacle)');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
