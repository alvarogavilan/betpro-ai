// Plan de apuestas del comité («cartera fiera»): cuánto apostar en cada estrategia según la banca.
// Base del estudio: 100 € por apuesta con una banca de 20.000 €  →  una unidad = 0,5 % de la banca.
// Pesos elegidos por el optimizador (14.295 repartos, Monte Carlo con incertidumbre de la ventaja, revalidado).
export const PESOS = { NBA1: 1.5, P1T_2GOLES: 1.5, NBA2_K2: 1, GRATIS_EMPATE: 0.5, F_R: 0.5, TENIS_CLV: 0.5, NHL_R1: 0.5, ESPORTS: 0.5 };
export const NOMBRES = { NBA1: 'NBA modelo 1', P1T_2GOLES: '1ª parte: 2 goles hacia el min 20', NBA2_K2: 'NBA (línea que se moverá)',
  GRATIS_EMPATE: 'Empates gratis', F_R: 'Fútbol 1X2', TENIS_CLV: 'Tenis', NHL_R1: 'NHL', ESPORTS: 'Esports (Elo vs precio)' };
export function banca() { const b = Number(process.env.BANCA || 400); return Number.isFinite(b) && b > 0 ? b : 400; }
/** € a apostar (redondeado a 0,50 €, mínimo 0,50 €). */
export function stakeEur(estrategia, b = banca()) {
  const u = b * 0.005 * (PESOS[estrategia] ?? 0.5);
  return Math.max(0.5, Math.round(u * 2) / 2);
}
/** Importe según la ventaja del pick (política definitiva del comité: «amplia con importe según ventaja», Kelly fraccional).
 *  ventaja = ventaja a posteriori de la estrategia × (valor del pick / valor medio de la estrategia); importe ∝ ventaja / (cuota − 1). */
export const VENTAJA = { NBA2_K2: [0.0158, 0.0314], GRATIS_EMPATE: [0.012, 0.0161], P1T_2GOLES: [0.010, 0.0456], NBA1: [0.012, 0.0371], ESPORTS: [0.02, 0.06] };
/** Importe «base» en la escala de una banca de 400 € (0,5–8 €): mide cuánta ventaja tiene el pick. Menos de 1 € = no se juega. */
export function importeBase(estrategia, valor, cuota) {
  const [mu, vm] = VENTAJA[estrategia] || [0, 1];
  if (!(cuota > 1) || !(mu > 0)) return stakeEur(estrategia, 400);
  const r = valor > 0 ? Math.min(2.5, Math.max(0.25, valor / vm)) : 1;
  const x = Math.round((((mu * r) / (cuota - 1)) / 0.005687) * 1.4987 * 2) / 2;
  return Math.min(8, Math.max(0.5, x));
}
/** Horquilla elegida por el usuario (variables APUESTA_MIN / APUESTA_MAX, p. ej. 50 y 100). null si no hay. */
export function horquilla(env = process.env) {
  const a = Number(env.APUESTA_MIN), z = Number(env.APUESTA_MAX);
  return a > 0 && z >= a ? [a, z] : null;
}
/** € a apostar: base 1 € → mínimo de la horquilla, base 8 € → máximo (redondeado a 5 €). Sin horquilla: proporcional a la banca. */
export function deBase(x, b = banca(), h = horquilla()) {
  if (h) { const [a, z] = h; return Math.round((a + ((Math.min(8, Math.max(1, x)) - 1) / 7) * (z - a)) / 5) * 5; }
  const k = b / 400; return Math.min(8 * k, Math.max(0.5, Math.round(x * k * 2) / 2));
}
export function stakeValor(estrategia, valor, cuota, b = banca(), h = horquilla()) { return deBase(importeBase(estrategia, valor, cuota), b, h); }
/** Importe del directo de la 1ª parte (base 3 € con banca 400). */
export function stakeDirecto(b = banca(), h = horquilla()) { return deBase(stakeEur('P1T_2GOLES', 400), b, h); }
/** Banca mínima recomendada para la horquilla (ruina < 2 % en 16 meses según banca_grande.py: 5.000 € para 50-100 €). */
export function bancaMinima(h = horquilla()) { return h ? Math.round(h[1] * 50 / 500) * 500 : null; }
export const eur = (x) => `${Number.isInteger(x) ? x : x.toFixed(2).replace('.', ',')} €`;
/** Directo 1ª parte con 2 goles: cuota mínima para «otro gol antes del descanso» (5 % sobre la justa; estable 2022-24 y 2025-26). */
export const DIRECTO_1T = [
  { minuto: 18, goleadora: 1.70, normal: 1.80 },
  { minuto: 20, goleadora: 1.76, normal: 1.85 },
  { minuto: 22, goleadora: 1.82, normal: 1.92 },
  { minuto: 25, goleadora: 1.96, normal: 2.12 },
];
const c2 = (x) => x.toFixed(2).replace('.', ',');
/** Texto del parte del día. activos: picks de empates pendientes; bal: {ayer:[...], n, eur} */
export function textoParte({ fecha, activos = [], bal = { ayer: [], n: 0, eur: 0, ganadas: 0 }, aprendizaje = null, b = banca() }) {
  const l = [`📋 <b>PARTE DEL DÍA</b> · ${fecha} · banca ${eur(b)}`, ''];
  l.push(`⚽ <b>Empates gratis</b> (${eur(stakeEur('GRATIS_EMPATE', b))} cada uno):`);
  if (activos.length) for (const p of activos) l.push(`• ${p.fecha} ${p.hora} (UK) · ${p.local} – ${p.visitante} · empate ≥ <b>${c2(p.cuotaMinima)}</b>`);
  else l.push('• Hoy no hay empates con valor. Lo normal es que salgan martes y viernes.');
  l.push('', `🏀 <b>NBA</b>: los picks llegan hacia las 08:20 (${eur(stakeEur('NBA2_K2', b))} cada uno). Si no llega nada es que hoy no hay ventaja o falta la clave.`);
  l.push('', `⏱️ <b>Directo 1ª parte, con tu ojo</b> (${eur(stakeEur('P1T_2GOLES', b))}): partido con <b>2 goles</b> y aún en la 1ª parte → «otro gol antes del descanso» solo si Bet365 paga al menos:`);
  for (const r of DIRECTO_1T) l.push(`• min ${r.minuto}: ${c2(r.goleadora)} (liga goleadora) · ${c2(r.normal)} (resto)`);
  l.push('Apunta la cuota que te dieron: así medimos la ventaja real.');
  if (bal.ayer.length || bal.n) {
    l.push('', '📊 <b>Empates gratis liquidados</b>');
    for (const x of bal.ayer) l.push(`${x.gano ? '✅' : '❌'} ${x.local} ${x.goles} ${x.visitante} · ${x.pnl >= 0 ? '+' : ''}${eur(x.pnl)}`);
    l.push(`Acumulado: ${bal.ganadas}/${bal.n} acertadas · ${bal.eur >= 0 ? '+' : ''}${eur(Math.round(bal.eur * 100) / 100)}`);
  }
  if (aprendizaje && aprendizaje.n) {
    const a = aprendizaje, pc = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1).replace('.', ',')} %`;
    l.push('', `🧠 <b>Aprendizaje</b> (últimos ${a.n} empates frente a la cuota de cierre): ${pc(a.media)}` +
      (a.pausa ? ' → <b>EN PAUSA</b>: el método ha dejado de ganar al cierre; sigo midiendo en papel y vuelve solo cuando mejore.' : ' → activo.') +
      (a.ligasFuera.length ? `\nLigas apartadas por perder al cierre: ${a.ligasFuera.join(', ')}.` : ''));
  }
  l.push('', 'Reglas: si la cuota ha bajado del mínimo, no entres. Tope diario: 10 % de la banca.');
  return l.join('\n');
}
