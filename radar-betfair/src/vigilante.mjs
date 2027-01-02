// Vigilante de la cartera: salud de cada especialista con sus resultados REALES (libro de picks de la rama «registro-picks»)
// y decisión automática del importe: normal, reducir a la mitad, pausar (solo en papel) o subir a confianza ALTA (1/01/2027).
// Nadie anota nada: se usa lo que el liquidador ya ha cerrado (ganada/perdida) y el CLV que escriben clv.mjs y cierre-smarkets.mjs.
//
// REGLA (test secuencial sencillo y robusto con pocas apuestas):
//   · Cada pick liquidado cuenta como 1 unidad apostada a su cuota: gana q − 1 o pierde 1 (las nulas y sin resultado no cuentan).
//     Así el ROI mide el MÉTODO, no los importes (que cambian con la banca, la horquilla y el propio vigilante).
//   · Para una ventaja supuesta r0, la probabilidad de acertar el pick i es p_i = (1 + r0) / q_i y la varianza de su beneficio
//     q_i² · p_i · (1 − p_i). El estadístico es z = (Σ beneficio − n · r0) / √(Σ varianzas): una CUSUM normalizada del beneficio
//     frente a lo esperado. Usa la varianza del propio modelo (no la de la muestra), así no se dispara con 5 fallos seguidos.
//   · z0 = test contra r0 = 0 (¿pierde dinero?) · zE = test contra la ventaja del estudio (¿rinde menos de lo prometido?).
//   · Unilateral: solo se actúa cuando la evidencia es CLARAMENTE peor (o, para sugerir subir, claramente mejor).
// Es una medida de todo el histórico del especialista; los picks en pausa se siguen liquidando en papel y cuentan, así que el
// especialista vuelve solo a «normal» cuando deja de cumplir la condición de pausa.
import { CARTERA, NOMBRES, fijarSalud, pausaManual } from './plan.mjs';
import { leer, precioConfirmado } from './registro.mjs';

/** Ventaja esperada de cada especialista (ROI por unidad) según el estudio: «ventaja encogida» (bayesiana, con penalización
 *  por búsqueda múltiple) de scripts/comite/calculo_total/resultados.json, que es la que usó el reparto de la cartera.
 *  NFL_VIENTO no está en ese estudio: hipótesis nula 0. */
export const ROI_ESPERADO = { P1T_2GOLES: 0.0211, NBA2_K2: 0.0093, TENIS_ATP: 0.0149, GRATIS_EMPATE: 0.0022, ESPORTS: 0.01, NFL_VIENTO: 0, NCAAB_ARBITROS: 0.05, NCAAB_PISTA: 0.05, NCAAB_DESCANSO: 0.03, NCAAB_VIVO: 0.03, BEISBOL_FRIO: 0.03, BEISBOL_VIENTO: 0.03, BEISBOL_CALOR: 0.03, BEISBOL_RARO: 0.03, BEISBOL_VUELO: 0.03, BEISBOL_CONTRA: 0.03, BEISBOL_SUMA: 0.03, BEISBOL_FORMULA: 0.03, BEISBOL_PROPIO: 0.03, BEISBOL_PRIMAVERA: 0.03, NCAAF_CERO: 0.03, LAB_SIN_GOLES: 0.05, LAB_HT_SIN_GOL: 0.05 };

// ------------------------------------------------------------------ umbrales (cambiar aquí)
/** REDUCIR (importe a la mitad): rinde claramente por debajo de lo que prometía el estudio… */
export const REDUCIR_N = 30;          // …con al menos 30 picks liquidados
export const REDUCIR_Z = -1.5;        // …y z frente a la ventaja del estudio por debajo de −1,5 (≈ 7 % de que sea mala suerte)
/** REDUCIR también si pierde de forma clara contra el precio de cierre (la señal más rápida de que no hay ventaja). */
export const REDUCIR_CLV_N = 20;      // con al menos 20 picks con CLV medido
export const REDUCIR_CLV = -0.02;     // y CLV medio por debajo de −2 %
/** PAUSAR (solo en papel, no se apuesta): pierde dinero de verdad. */
export const PAUSAR_N = 50;           // al menos 50 picks liquidados
export const PAUSAR_Z = -2;           // y z frente a 0 por debajo de −2 (≈ 2 % de que sea mala suerte con ventaja nula)
/** SUBIR (1/01/2027, automático): el método pasa a confianza ALTA (100 € en vez de 50 €) mientras lo cumpla.
 *  Solo sube lo que ya aprobó su examen y además gana con apuestas reales. scripts/comite/calendario_2027/ascenso.py:
 *  con la ventaja prudente, de 194 a 251 € al mes de media, y el año malo (1 de cada 10) mejora de 429 a 512 €. */
export const SUBIR_N = 40;            // al menos 40 picks reales liquidados
export const SUBIR_Z = 1;             // z frente a 0 de +1 o más
                                      // y, si hay CLV medido, que no sea negativo
/** Multiplicador del importe según la decisión. */
/** Importe fijo de 50 €: con unas 45 apuestas al año subiría por pura suerte una de cada ocho primaveras (auditoría del 1/01/2027). */
export const SIN_SUBIR = new Set(['BEISBOL_PRIMAVERA']);
export const FACTOR = { normal: 1, subir: 1, reducir: 0.5, pausar: 0 };

/** Especialista de un pick: campo «especialista» si lo trae; si no, por el tipo de ficha del libro. */
export const POR_TIPO = { directo: 'P1T_2GOLES', nba: 'NBA2_K2', tenis: 'TENIS_ATP', empate: 'GRATIS_EMPATE', valor: 'GRATIS_EMPATE', esports: 'ESPORTS', nfl: 'NFL_VIENTO', ncaab: 'NCAAB_ARBITROS', pista: 'NCAAB_PISTA', descanso: 'NCAAB_DESCANSO', vivo: 'NCAAB_VIVO' };
/** Reglas cambiadas a fondo: las apuestas de antes no juzgan la versión nueva (siguen en el libro y en el balance). */
export const DESDE = { NCAAB_ARBITROS: '2027-01-02T11:00:00Z' };   // solo con la lista de 10 árbitros
export const especialistaDe = (r) => r?.especialista || POR_TIPO[r?.tipo] || null;
export const CORTO = { P1T_2GOLES: 'P1T', NBA2_K2: 'NBA', TENIS_ATP: 'Tenis', GRATIS_EMPATE: 'Empates', ESPORTS: 'Esports', NFL_VIENTO: 'NFL', NCAAB_ARBITROS: 'Árbitros', NCAAB_PISTA: 'Pista', NCAAB_DESCANSO: 'Descanso', NCAAB_VIVO: 'En directo NCAAB', BEISBOL_FRIO: 'Béisbol frío', BEISBOL_VIENTO: 'Béisbol viento', BEISBOL_CALOR: 'Béisbol calor', BEISBOL_RARO: 'Béisbol frío raro', BEISBOL_FORMULA: 'Béisbol línea alta', BEISBOL_PROPIO: 'Béisbol campo', BEISBOL_PRIMAVERA: 'Béisbol pretemporada', BEISBOL_CONTRA: 'Béisbol viento en contra', BEISBOL_SUMA: 'Béisbol viento y frío', NCAAF_CERO: 'Gran favorito NCAAF', BEISBOL_VUELO: 'Béisbol viento a favor', LAB_SIN_GOLES: 'Lab sin goles', LAB_HT_SIN_GOL: 'Lab 1T sin gol' };
/** CLV de un pick: el de Smarkets (mismo contrato) si lo hay; si no, el de Pinnacle de los empates. */
export const clvDe = (r) => (Number.isFinite(r?.clv_sm) ? r.clv_sm : Number.isFinite(r?.clv) ? r.clv : null);

/** z de la CUSUM normalizada: (Σ beneficio − n·r0) / √(Σ q²·p·(1−p)), con p = (1 + r0)/q. */
export function zFrente(picks, r0) {
  let s = 0, v = 0;
  for (const { q, b } of picks) {
    const p = Math.min(0.99, Math.max(0.01, (1 + r0) / q));
    s += b - r0; v += q * q * p * (1 - p);
  }
  return v > 0 ? s / v ** 0.5 : 0;
}

/** Decisión para un especialista a partir de sus números. */
export function decidir({ n, z0, zE, clv, nClv, nD = 0, zD = 0 }) {   // nD, zD: solo apuestas enviadas con importe (sin papel)
  if (n >= PAUSAR_N && z0 < PAUSAR_Z) return { decision: 'pausar', motivo: `pierde de forma clara (z ${fmt(z0)} frente a 0 en ${n} picks)` };
  if (n >= REDUCIR_N && zE < REDUCIR_Z) return { decision: 'reducir', motivo: `rinde menos de lo esperado (z ${fmt(zE)} frente al estudio en ${n} picks)` };
  if (nClv >= REDUCIR_CLV_N && clv < REDUCIR_CLV) return { decision: 'reducir', motivo: `pierde contra el cierre (CLV ${pct(clv)} en ${nClv} picks)` };
  if (nD >= SUBIR_N && zD >= SUBIR_Z && z0 >= SUBIR_Z && !(nClv > 0 && clv < 0)) return { decision: 'subir', motivo: `gana con apuestas reales (z ${fmt(zD)} en ${nD} picks): confianza ALTA` };
  return { decision: 'normal', motivo: '' };
}

/** Salud de cada especialista de la cartera (y de cualquier otro que aparezca en el libro).
 *  recs: picks del libro (registro.leer). cartera: {ESTRATEGIA: unidades}. Función pura. */
export function saludEspecialistas(recs = [], cartera = CARTERA, esperado = ROI_ESPERADO) {
  const por = Object.fromEntries(Object.keys(cartera).map((k) => [k, []]));
  for (const r of recs) {
    const e = especialistaDe(r); if (!e || (DESDE[e] && r.enviado < DESDE[e])) continue;
    (por[e] ||= []).push(r);
  }
  const out = {};
  for (const [e, rs] of Object.entries(por)) {
    const picks = rs.filter((r) => (r.estado === 'ganada' || r.estado === 'perdida') && +(r.cuotaTomada || r.cuota) > 1)
      .map((r) => { const q = +(r.cuotaTomada || r.cuota); return { q, b: r.estado === 'ganada' ? q - 1 : -1, dinero: !r.papel && r.importe > 0 && precioConfirmado(r) }; });
    const conDinero = picks.filter((x) => x.dinero);
    const n = picks.length, u = picks.reduce((s, x) => s + x.b, 0);
    const cl = rs.map(clvDe).filter((x) => x != null);
    const clv = cl.length ? cl.reduce((s, x) => s + x, 0) / cl.length : null;
    const rE = esperado[e] ?? 0;
    const z0 = zFrente(picks, 0), zE = zFrente(picks, rE);
    const pm = pausaManual(e), d = pm ? { decision: 'pausar', motivo: pm } : decidir({ n, z0, zE, clv, nClv: cl.length, nD: SIN_SUBIR.has(e) ? 0 : conDinero.length, zD: zFrente(conDinero, 0) });
    out[e] = { especialista: e, unidades: cartera[e] ?? null, n, beneficio: r2(u), roi: n ? r4(u / n) : null, clv: clv == null ? null : r4(clv), nClv: cl.length,
      roiEsperado: rE, z0: r2(z0), zE: r2(zE), ...d, factor: FACTOR[d.decision] };
  }
  return out;
}

/** Pone en marcha el multiplicador de importes (plan.mjs) con la salud calculada. Devuelve la salud. */
export function aplicarSalud(salud) {
  fijarSalud(Object.fromEntries(Object.values(salud || {}).map((s) => [s.especialista, { decision: s.decision, factor: s.factor }])));
  return salud;
}
/** Lee el libro y aplica la salud. Sin libro (o si falla) no toca nada: todo sigue «normal». */
export function cargarSalud(dir, log = console.log) {
  if (!dir) return null;
  try {
    const s = aplicarSalud(saludEspecialistas(leer(dir)));
    log(`vigilante: ${Object.values(s).map((x) => `${x.especialista} ${x.decision} (n ${x.n})`).join(' · ')}`);
    return s;
  } catch (e) { log(`vigilante: ${e.message}`); return null; }
}

// ------------------------------------------------------------------ texto para el resumen de la mañana
const ICONO = { normal: '✅', reducir: '⚠️', pausar: '⏸️', subir: '⬆️' };
const fmt = (x) => x.toFixed(1).replace('.', ',');
const pct = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1).replace('.', ',')} %`;
const r2 = (x) => Math.round(x * 100) / 100, r4 = (x) => Math.round(x * 10000) / 10000;
const ACCION = { reducir: 'vuelve a 50 € y no puede subir', pausar: 'EN PAUSA: solo en papel, no se apuesta', subir: 'sube a confianza ALTA (importe máximo)' };
/** A Telegram solo van los avisos de los métodos con dinero que no estén normales; con todo=true, también las pruebas y la línea compacta. */
const CON_DINERO = new Set(['P1T_2GOLES', 'GRATIS_EMPATE', 'NFL_VIENTO']);
export function textoSalud(salud, todo = false) {
  const xs = Object.values(salud || {}).filter((s) => s.unidades != null || s.n);
  if (!xs.length) return '';
  const l = [];
  for (const s of xs.filter((x) => x.decision !== 'normal' && (todo || (CON_DINERO.has(x.especialista) && x.decision !== 'subir')))) {   // subir no se anuncia: el importe ya va en cada aviso
    l.push(`${ICONO[s.decision]} <b>${NOMBRES[s.especialista] || CORTO[s.especialista] || s.especialista}</b>: ${ACCION[s.decision]} · ${s.motivo}` +
      ` · ROI ${pct(s.roi ?? 0)}${s.clv != null ? ` · CLV ${pct(s.clv)}` : ''}.`);
  }
  if (todo) l.push(`🩺 Salud: ${xs.map((s) => `${CORTO[s.especialista] || s.especialista} ${ICONO[s.decision]}${s.n ? ` ${s.n}` : ''}`).join(' · ')}`);
  return l.join('\n');
}
