// Árbitro final del comité (scripts/comite/arbitro/arbitro.py, ARBITRO_MODELO=gb): mezcla de árboles potenciados + logístico,
// entrenada con todos los picks de todos los especialistas 2019-2026. Estima la probabilidad REAL de acierto de cada pick
// (especialista, cuota y valor estimado) y su valor «corregido». Se exporta como tabla cuota × valor por especialista; aquí se interpola.
// Escalones (rejilla.py, criterio fijado antes: máximo Sharpe diario en ELEGIR sin bajar €/día), a ciegas dic 2025 – dic 2026:
// ⭐ valor ≥ 8 % ×1,5 · ⭐⭐ ≥ 12 % ×4 · resto ×1 · sin valor fuera → 62 €/día, 61 % de días verdes, bache 2.904 € (base 100 €).
// ⚠️ APAGADO el 5/12/2026 (solo se enciende con ARBITRO=1). Revisión: en los libros de NBA, NHL y esports el «valor» se
// calculó con la línea/cuota de CIERRE, que no se conoce al apostar; el árbitro aprendió de esa fuga. Sin ella, a ciegas,
// no mejora el rendimiento por euro (+4,5 % frente a +4,6 % mandando todo): no se usa ni para quitar picks ni para el importe.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'datos');
const TAB = JSON.parse(fs.readFileSync(path.join(DIR, 'arbitro_gb.json'), 'utf8'));
const CO = JSON.parse(fs.readFileSync(path.join(DIR, 'arbitro.json'), 'utf8')); // logístico simple: reserva para especialistas sin tabla
export const ESTRELLA = 0.08, DOBLE = 0.12;
const lg = (p) => { const q = Math.min(0.999, Math.max(0.001, p)); return Math.log(q / (1 - q)); };
function pos(arr, x) { // índice fraccional de x en una rejilla creciente (con tope en los extremos)
  if (x <= arr[0]) return 0; if (x >= arr[arr.length - 1]) return arr.length - 1;
  let i = 0; while (arr[i + 1] < x) i++; return i + (x - arr[i]) / (arr[i + 1] - arr[i]);
}
function deTabla(g, cuota, ev) {
  const a = pos(TAB.cuotas, cuota), b = pos(TAB.valores, ev), i = Math.floor(a), j = Math.floor(b);
  const i1 = Math.min(i + 1, TAB.cuotas.length - 1), j1 = Math.min(j + 1, TAB.valores.length - 1), fa = a - i, fb = b - j;
  return (1 - fa) * ((1 - fb) * g[i][j] + fb * g[i][j1]) + fa * ((1 - fb) * g[i1][j] + fb * g[i1][j1]);
}
function deLogistico(estrategia, ev, cuota) {
  const li = lg(1 / cuota), [a, b, c] = CO.est[estrategia] || [0, 0, 0];
  return 1 / (1 + Math.exp(-(CO.intercepto + CO.logit_imp * li + CO.ev * ev + CO.log_cuota * Math.log(cuota) + a + b * li + c * ev)));
}
/** estrategia del libro (NBA2_K2, GRATIS_EMPATE, ESPORTS_ELO, TENIS_ATP, P1T_2GOLES…), valor estimado por el especialista y cuota. */
export function juicio(estrategia, valor, cuota) {
  if (!(cuota > 1)) return null;
  const ev = Math.min(1, Math.max(-0.5, Number(valor) || 0)), g = TAB.est[estrategia];
  const p = g ? deTabla(g, cuota, ev) : deLogistico(estrategia, ev, cuota);
  const v = p * cuota - 1, nivel = v >= DOBLE ? 2 : v >= ESTRELLA ? 1 : 0;
  return { p, valor: v, nivel, estrella: nivel > 0 };
}
