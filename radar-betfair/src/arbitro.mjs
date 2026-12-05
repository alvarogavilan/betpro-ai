// Árbitro final del comité (scripts/comite/arbitro/arbitro.py): con todos los picks de todos los especialistas 2019-2026,
// estima la probabilidad REAL de acierto de cada pick (especialista, cuota y valor estimado) y su valor «corregido».
// A ciegas (dic 2025 – dic 2026, 3.213 picks): ⭐ valor ≥ 6 % → ROI +15 % (también +16 % en la mitad de elegir);
// valor < 0 → ROI 0 % (no aporta nada: se quitan); el resto ≈ +3-5 %.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const CO = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'datos/arbitro.json'), 'utf8'));
export const ESTRELLA = 0.06;
const lg = (p) => { const q = Math.min(0.999, Math.max(0.001, p)); return Math.log(q / (1 - q)); };
/** estrategia del libro (NBA2_K2, GRATIS_EMPATE, ESPORTS_ELO, TENIS_ATP, P1T_2GOLES…), valor estimado por el especialista y cuota. */
export function juicio(estrategia, valor, cuota) {
  if (!(cuota > 1)) return null;
  const ev = Math.min(1, Math.max(-0.5, Number(valor) || 0)), li = lg(1 / cuota);
  const [a, b, c] = CO.est[estrategia] || [0, 0, 0];
  const z = CO.intercepto + CO.logit_imp * li + CO.ev * ev + CO.log_cuota * Math.log(cuota) + a + b * li + c * ev;
  const p = 1 / (1 + Math.exp(-z));
  return { p, valor: p * cuota - 1, estrella: p * cuota - 1 >= ESTRELLA };
}
