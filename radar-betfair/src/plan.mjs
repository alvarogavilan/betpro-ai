import { juicio } from './arbitro.mjs';
// Plan de apuestas del comité («cartera fiera»): cuánto apostar en cada estrategia según la banca.
// Base del estudio: 100 € por apuesta con una banca de 20.000 €  →  una unidad = 0,5 % de la banca.
// Pesos elegidos por el optimizador (14.295 repartos, Monte Carlo con incertidumbre de la ventaja, revalidado).
export const PESOS = { NBA1: 1.5, P1T_2GOLES: 1.5, NBA2_K2: 1, GRATIS_EMPATE: 0.5, F_R: 0.5, TENIS_CLV: 0.5, NHL_R1: 0.5, ESPORTS: 0.5, TENIS_ATP: 0.5 };
export const NOMBRES = { NBA1: 'NBA modelo 1', P1T_2GOLES: '1ª parte: 2 goles hacia el min 20', NBA2_K2: 'NBA (línea que se moverá)',
  GRATIS_EMPATE: 'Empates gratis', F_R: 'Fútbol 1X2', TENIS_CLV: 'Tenis', NHL_R1: 'NHL', ESPORTS: 'Esports (Elo vs precio)', TENIS_ATP: 'Tenis ATP (gran cálculo)' };
export function banca() { const b = Number(process.env.BANCA || 400); return Number.isFinite(b) && b > 0 ? b : 400; }
/** € a apostar (redondeado a 0,50 €, mínimo 0,50 €). */
export function stakeEur(estrategia, b = banca()) {
  const u = b * 0.005 * (PESOS[estrategia] ?? 0.5);
  return Math.max(0.5, Math.round(u * 2) / 2);
}
/** Importe según la ventaja del pick (política definitiva del comité: «amplia con importe según ventaja», Kelly fraccional).
 *  ventaja = ventaja a posteriori de la estrategia × (valor del pick / valor medio de la estrategia); importe ∝ ventaja / (cuota − 1). */
export const VENTAJA = { NBA2_K2: [0.0158, 0.0314], GRATIS_EMPATE: [0.012, 0.0161], P1T_2GOLES: [0.010, 0.0456], NBA1: [0.012, 0.0371], ESPORTS: [0.02, 0.06], TENIS_ATP: [0.06, 0.08] };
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
/** Reparto de la cartera (cálculo total 5/12/2026: 32.767 combinaciones y 3.124 repartos con ventaja encogida y Monte Carlo,
 *  scripts/comite/calculo_total). Sobre la base de 100 €: el directo, que es el más fiable, va a 150 €; el resto a 50 €.
 *  Frente a todo a 100 €: +24 % de beneficio esperado, más probabilidad de acabar en verde (71 % frente a 68 %) y menos bache.
 *  CARTERA_PLANA=1 vuelve a 100 € en todo. */
export const CARTERA = { P1T_2GOLES: 1.5, NBA2_K2: 0.5, TENIS_ATP: 0.5, GRATIS_EMPATE: 0.5, ESPORTS: 0.5, NFL_VIENTO: 1, NCAAB_ARBITROS: 0.5, NCAAB_PISTA: 0.5, NCAAB_DESCANSO: 0.5, NCAAB_VIVO: 0.5, BEISBOL_FRIO: 0.5, BEISBOL_VIENTO: 0.5, BEISBOL_CALOR: 0.5, BEISBOL_RARO: 0.5, BEISBOL_VUELO: 0.5, BEISBOL_CONTRA: 0.5, BEISBOL_SUMA: 0.5, BEISBOL_FORMULA: 0.5, BEISBOL_PROPIO: 0.5, BEISBOL_PRIMAVERA: 0.5, NCAAF_CERO: 0.5 };
export function pesoCartera(estrategia, h = horquilla(), env = process.env) { return h && env.CARTERA_PLANA !== '1' ? (CARTERA[estrategia] ?? 1) : 1; }
const conPeso = (x, est, h) => { const k = pesoCartera(est, h); return k === 1 ? x : Math.max(5, Math.round((x * k) / 5) * 5); };
/** Política final (scripts/comite/arbitro/politica_final.py, a ciegas dic 2025–dic 2026, picks que se envían hoy):
 *  ⭐ (valor ≥ 8 %) ×1,5 · ⭐⭐ (≥ 12 %) ×4 · resto ×1 · sin valor fuera → 62 €/día y 61 % de días verdes con base 100 €,
 *  frente a 11 €/día y 52 % mandando todo igual. ESTRELLA_X / DOBLE_X cambian los multiplicadores (1 = sin árbitro). */
const ARB = { ESPORTS: 'ESPORTS_ELO' };
export const factorArbitro = (estrategia, valor, cuota, env = process.env) => {
  if (env.ARBITRO !== '1') return 1; // APAGADO (5/12/2026): ver arbitro.mjs
  const j = juicio(ARB[estrategia] || estrategia, valor, cuota); if (!j || !j.nivel) return 1;
  return j.nivel === 2 ? Number(env.DOBLE_X || 4) : Number(env.ESTRELLA_X || 1.5);
};
/** Vigilante de la cartera (vigilante.mjs): multiplicador por especialista según sus resultados reales.
 *  {ESTRATEGIA: {decision, factor}}: 'reducir' → ×0,5 · 'pausar' → 0 (solo en papel) · resto ×1. Vacío = todo normal. */
export const SALUD = {};
/** Pausas decididas a mano tras revisar un especialista (solo en papel, importe 0, sin Telegram), aunque el vigilante aún
 *  no tenga muestra para pausarlo solo. QUITAR_PAUSA_MANUAL=1 las desactiva todas.
 *  NBA2_K2 (11/12/2026): esta temporada pierde a ciegas (−10 % en 66 picks del estudio y 0 de 4 reales) aunque acierta la
 *  dirección del movimiento de la línea: el movimiento no basta para ganar a la cuota 1,87. Vuelve si el papel lo confirma. */
export const PAUSA_MANUAL = {
  // 29/12/2026: el ciego 2026 pidió el tiempo en la ciudad equivocada en 562 de 813 partidos; bien situados solo hay 9 fríos (−17 %).
  // 2024-25 sí está bien (+18 %, n 307), pero son los años con los que se eligió. Vuelve si un ciego bien situado lo confirma.
  BEISBOL_FRIO: 'pausa manual: la prueba a ciegas de 2026 usó estadios equivocados; solo en papel hasta repetirla',
  // 26/12/2026: señal muy fuerte con pocos casos en el ciego (38); se decide antes de que empiece
  BEISBOL_VIENTO: 'pausa manual: en examen, se decide antes de que empiece en febrero',
  // 1/01/2027 (scripts/comite/linea_rara): muy buena en tres años ya vistos; falta examinarla con partidos de 2027
  // 2/01/2027 (scripts/comite/ola5/adelantador): con la cuota de salida de Bet365 pierde un 5,7 % en 2021-25 (337 partidos, repetido desde cero);
  // ganaba por años anteriores a 2020 y por aperturas de ESPN que no eran de fiar. Sigue en papel.
  BEISBOL_VUELO: 'pausa manual: pierde con las cuotas de salida de Bet365 de 2021-25; solo en papel',
  // 2/01/2027: +22,8 % en 149 apuestas sin mirar, pero deja de ganar con media carrera peor; examen en papel el 30/06/2027
  BEISBOL_PROPIO: 'pausa manual: en examen con partidos de 2027; solo en papel',
  BEISBOL_FORMULA: 'pausa manual: en examen con partidos de 2027; solo en papel',
   NBA2_K2: 'pausa manual: esta temporada pierde (−10 % a ciegas en 66 picks y 0/4 reales); se sigue midiendo en papel',
  // 22/12/2026 (scripts/comite/tenis_fondo): el Elo solo pierde en ATP 2025-26 contra la apertura de las casas (−5 a −15 %); repetir el examen antes de apostar
  TENIS_ATP: 'pausa manual: el Elo pierde con datos de 2025-26 (−1 a −15 %); solo en papel hasta repetir el examen',
  // 25/12/2026: el usuario no quiere nada en prueba en Telegram; el empate no tiene ventaja demostrada (la encogida es +0,2 %)
  GRATIS_EMPATE: 'pausa manual: en prueba, sin ventaja demostrada; solo en papel',
  // 25/12/2026: el usuario solo quiere recibir lo que debe apostar y delega la decisión. Acierta 62 de 122, solo paga la cuota mínima
  // en 8 de 42 avisos y a precios reales pierde un 6,6 % (scripts/comite/directo_precio_real)
  P1T_2GOLES: 'pausa manual: a precios reales pierde (−6,6 % en 234 avisos); solo en papel hasta que apruebe',
  // 25/12/2026: aprobado, pero al usuario no le gusta apostar en contra ni las muchas pérdidas pequeñas: no se le envía
  PAGO_CUBIERTO: 'pausa manual: el usuario no quiere este tipo de apuesta (dos casas, muchas pérdidas pequeñas)',
  ESPORTS: 'pausa manual: no supera el margen (872 variantes, 0 aprobadas; scripts/comite/mesa_esports); solo en papel' };
export const pausaManual = (e, env = process.env) => (env.QUITAR_PAUSA_MANUAL === '1' ? null : PAUSA_MANUAL[e] || null);
export function fijarSalud(s = {}) { for (const k of Object.keys(SALUD)) delete SALUD[k]; Object.assign(SALUD, s); }
export const factorSalud = (estrategia) => { if (pausaManual(estrategia)) return 0; const f = SALUD[estrategia]?.factor; return Number.isFinite(f) && f >= 0 ? f : 1; };
export const enPausa = (estrategia) => !!pausaManual(estrategia) || SALUD[estrategia]?.decision === 'pausar';
const conSalud = (x, est, h) => { const k = factorSalud(est); return k === 1 ? x : k === 0 ? 0 : h ? Math.max(5, Math.round((x * k) / 5) * 5) : Math.max(0.5, Math.round(x * k * 2) / 2); };
/** Importe por confianza (petición del usuario, 22/12/2026): 50 € o 100 €, nada más, y lo decide el sistema.
 *  ALTA (máximo de la horquilla): solo métodos con ventaja demostrada a ciegas. NORMAL (mínimo): el resto de los que se juegan.
 *  Hoy solo el viento NFL es ALTA. El directo de la 1.ª parte baja de 150 € a 50 €: va en positivo, pero aún sin seguridad
 *  estadística (z ≈ 1 en 124 picks); si la alcanza se sube a mano. El vigilante baja una ALTA a NORMAL, o la pausa (0).
 *  1/01/2027: el vigilante también SUBE solo a ALTA cualquier método con dinero que lleve 40 apuestas reales ganando (vigilante.mjs). */
/** 2/01/2027: también los árbitros, ya solo con la lista de 10 (examen escrito antes, ncaab_arbitros/PROTOCOLO.md). */
export const CONFIANZA_ALTA = new Set(['NFL_VIENTO', 'NCAAB_ARBITROS']);
export const confianza = (e) => ((CONFIANZA_ALTA.has(e) || SALUD[e]?.decision === 'subir') && factorSalud(e) >= 1 ? 'ALTA' : 'NORMAL');
const importeConfianza = (e, h) => (factorSalud(e) === 0 ? 0 : confianza(e) === 'ALTA' ? h[1] : h[0] < h[1] ? h[0] : Math.round(h[1] / 2)); // horquilla vieja 100-100 → 50
export function stakeValor(estrategia, valor, cuota, b = banca(), h = horquilla()) {
  if (h) return importeConfianza(estrategia, h);
  const x = conPeso(deBase(importeBase(estrategia, valor, cuota), b, h), estrategia, h), k = factorArbitro(estrategia, valor, cuota);
  return conSalud(k === 1 ? x : h ? Math.round((x * k) / 5) * 5 : Math.round(x * k * 2) / 2, estrategia, h);
}
/** Importe del directo de la 1ª parte (base 3 € con banca 400). */
export function stakeDirecto(b = banca(), h = horquilla()) { if (h) return importeConfianza('P1T_2GOLES', h); return conSalud(conPeso(deBase(stakeEur('P1T_2GOLES', 400), b, h), 'P1T_2GOLES', h), 'P1T_2GOLES', h); }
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
  const l = [`📋 <b>PARTE DEL DÍA</b> · ${fecha}`, ''];
  l.push(`⚽ <b>Empates gratis</b> (${eur(stakeEur('GRATIS_EMPATE', b))} cada uno):`);
  if (activos.length) for (const p of activos) l.push(`• ${p.fecha} ${p.hora} (UK) · ${p.local} – ${p.visitante} · empate ≥ <b>${c2(p.cuotaMinima)}</b>`);
  else l.push('• Hoy no hay empates con valor. Lo normal es que salgan martes y viernes.');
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
  l.push('', 'Si la cuota ha bajado del mínimo, no apuestes.');
  return l.join('\n');
}
