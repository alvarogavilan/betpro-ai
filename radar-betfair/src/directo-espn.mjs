#!/usr/bin/env node
// Avisos en directo de la 1ª parte (método del comité: 2 goles hacia el minuto 18-25 → «1ª parte Más de 2,5»).
// Solo usa marcadores gratis de ESPN; la cuota la comprueba el usuario en Bet365 con la cuota mínima del aviso.
// Uso: node src/directo-espn.mjs enviados.json   (env DURACION_MIN, INTERVALO_S, BANCA, TELEGRAM_*)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { partidosFutbolEnJuego, GOLEADORAS, LIGAS } from './espn.mjs';
import { partidosLS, mismoPartido, JUVENIL } from './livescore.mjs';
import { over25Primera } from './smarkets.mjs';
import { anotar, deDirecto, entradaDirecto, sincronizar, siguienteNumero } from './registro.mjs';
import { ciclo as liquidar } from './liquidador.mjs';
import { DIRECTO_1T, stakeDirecto, eur, enPausa, horquilla, confianza } from './plan.mjs';
import { cargarSalud } from './vigilante.mjs';
import { fichaDirecto, tablaDirecto } from './ficha.mjs';
import { enviarTelegram, credenciales, ultimoId } from './envio.mjs';
import { candidatosLab, deLaboratorio, textoLab } from './laboratorio-directo.mjs';

const c2 = (x) => x.toFixed(2).replace('.', ',');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Cuota mínima para el minuto (interpolada en la tabla; fuera de 22-26 no hay aviso). */
/** Ajuste por cómo van los 2 goles (diferencia del marcador): con 2-0 / 0-2 el 3.er gol llega más que con 1-1.
 *  Prueba a ciegas con ESPN 2018-2026 (10.292 casos, 183 ligas): entrenado hasta 2023, en 2024-26 el 2-0 acertó 59,6 %
 *  y el 1-1 53,5 %; mejora la predicción en los tres cortes probados (2023, 2024 y 2025). En logit: 1-1 −0,09, 2-0 +0,08. */
export const ESTADO = { 0: -0.09, 2: 0.08 };
/** Aprendizaje con los picks reales: cada aviso liquidado se suma a la historia de su liga como un partido más.
 *  Δlogit = Σ(resultado − prob. del aviso) / ((partidos históricos de la liga + avisos) · p̄(1−p̄)), con tope ±0,3.
 *  Ej.: dos fallos seguidos en la Bundesliga (85 casos de historia) suben su cuota mínima ≈ 2-3 %; si siguen fallando, sube más. */
export const VIVO = {};
export function aprenderDeResultados(picks, tabla = tablaDirecto()) {
  const por = {};
  for (const r of picks) {
    const liga = r?.resolver?.liga; if (!liga || r.tipo !== 'directo' || !['ganada', 'perdida'].includes(r.estado) || !(r.cuota > 1)) continue;
    const p = Math.min(0.9, Math.max(0.2, 1.04 / r.cuota)); (por[liga] ||= []).push([r.estado === 'ganada' ? 1 : 0, p]);
  }
  for (const k of Object.keys(VIVO)) delete VIVO[k];
  for (const [liga, xs] of Object.entries(por)) {
    const n0 = tabla.ligas?.[liga]?.por_minuto?.['21']?.[0] || 60, pb = xs.reduce((a, x) => a + x[1], 0) / xs.length;
    const d = xs.reduce((a, [y, p]) => a + y - p, 0) / ((n0 + xs.length) * pb * (1 - pb));
    VIVO[liga] = Math.max(-0.3, Math.min(0.3, Math.round(d * 1000) / 1000));
  }
  return VIVO;
}
export function picksDirecto(reg) {
  const out = []; const base = path.join(reg, 'picks');
  try { for (const dia of fs.readdirSync(base)) for (const f of fs.readdirSync(path.join(base, dia))) if (f.startsWith('dir-')) { try { out.push(JSON.parse(fs.readFileSync(path.join(base, dia, f), 'utf8'))); } catch {} } } catch {}
  return out;
}
export function cuotaMinima(min, goleadora, liga, dif) {
  const q = cuotaMinimaGlobal(min, goleadora); if (!q) return q;
  const est = ESTADO[Math.abs(dif)] || 0;
  if (!liga) { if (!est) return q; const pg = 1.04 / q, pe = 1 / (1 + Math.exp(-(Math.log(pg / (1 - pg)) + est))); return Math.round(q * Math.min(1.15, Math.max(0.88, pg / pe)) * 100) / 100; }
  // ajuste por liga (validado a ciegas, ver scripts/comite/ficha/directo_por_liga.py): ligas goleadoras piden menos cuota
  const off = (tablaDirecto().desplazamiento?.[liga] || 0) + (VIVO[liga] || 0) + est, pg = 1.04 / q, pl = 1 / (1 + Math.exp(-(Math.log(pg / (1 - pg)) + off)));
  // ligas con historia solo de ESPN (Sudamérica, MLS, copas…): la prueba a ciegas (entreno 2023-25, prueba 2026, 493 casos)
  // da ≈ 0 % a la cuota mínima justa, sin el +4 % de las ligas europeas: se pide un 5 % más para recuperar ese colchón
  // ligas de LiveScore: prueba a ciegas 6/12 (entreno < 1/7/2026; colchón elegido con jul-ago y comprobado en sep-dic,
  // 1.764 casos): a la cuota mínima sin colchón ya ganan +5,8 %; con un 3 % de colchón +8,8 % (IC90 5-13 %)
  const fl = tablaDirecto().ligas?.[liga], colchon = fl?.fuente === 'livescore' ? (tablaDirecto().colchon_ls || 1.03) : fl?.menor ? (tablaDirecto().colchon_menor || 1.10) : (fl?.fuente_espn || fl?.fuente === 'livescore') ? (tablaDirecto().colchon_espn || 1.05) : 1;
  return Math.round(q * Math.min(1.15, Math.max(0.88, pg / pl)) * colchon * 100) / 100;
}
/** Desde qué minuto se avisa. Revisión del 5/12 (scripts/comite/fiera/unders_1t.py, 245 ligas minuto a minuto, 2022-2026):
 *  con 2 goles, el «más goles» en el min 17-20 queda en ≈ +1 % si la casa conoce a los equipos (y negativo si es lista),
 *  mientras que del 22 al 30 gana en entrenamiento, validación y prueba a ciegas (+3 a +6 %). Antes se avisaba desde el 17. */
export const DESDE_MIN = () => Number(process.env.DIRECTO_DESDE || 22);
function cuotaMinimaGlobal(min, goleadora) {
  const T = DIRECTO_1T, col = goleadora ? 'goleadora' : 'normal';
  if (!(min >= DESDE_MIN() && min <= 26)) return null;
  if (min <= T[0].minuto) return T[0][col];
  for (let i = 1; i < T.length; i++) if (min <= T[i].minuto) {
    const a = T[i - 1], b = T[i], f = (min - a.minuto) / (b.minuto - a.minuto);
    return Math.round((a[col] + f * (b[col] - a[col])) * 100) / 100;
  }
  return Math.round((T.at(-1)[col] + 0.07 * (min - T.at(-1).minuto)) * 100) / 100;
}
/** Solo ligas con historia propia en la base (34 ligas, 2023-26). En las demás (Sudamérica salvo Brasil, MLS, México,
 *  copas europeas) no hay datos para saber cuántas veces llega el 3.er gol: el método no está probado ahí y no se avisa.
 *  Ejemplo: Paraguay no está en la base y la única liga sudamericana que sí está (Brasil) convierte el 44,5 % al min 24
 *  frente al 50,5 % de la media: avisar allí con la cuota de la media es apostar sin ventaja. */
// Competiciones que Bet365 no ofrece en directo con «1ª parte – goles» (5/12/2026: aviso de Duke–Stanford, NCAA femenina,
// que no aparecía en Bet365): no se vigilan aunque tengan historia.
export const SIN_BET365 = new Set(['usa.ncaa.w.1', 'usa.ncaa.m.1']);
export const conDatos = (liga) => !SIN_BET365.has(liga) && !!tablaDirecto().ligas?.[liga];
/** Ligas que se vigilan: todas las que tienen historia en la tabla (las de ESPN añadidas traen su nombre). */
export function ligasVigiladas() {
  for (const [k, v] of Object.entries(tablaDirecto().ligas || {})) if (!LIGAS[k]) LIGAS[k] = v.nombre || k;
  return Object.keys(LIGAS).filter((k) => !k.startsWith('ls.') && conDatos(k));
}
/** Partidos de LiveScore de las ligas ls.* con historia, sin los que ya vigila ESPN. */
export async function partidosDeLiveScore(deEspn, fetchFn = globalThis.fetch) {
  const ls = new Set(Object.keys(tablaDirecto().ligas || {}).filter((k) => k.startsWith('ls.') && conDatos(k)));
  if (!ls.size) return [];
  for (const k of ls) if (!LIGAS[k]) LIGAS[k] = tablaDirecto().ligas[k].nombre || k;
  return (await partidosLS(fetchFn, ls)).filter((p) => !deEspn.some((q) => mismoPartido(p, q)));
}
export function candidatos(partidos, enviados = {}) {
  return partidos.filter((p) => p.parte === 1 && p.gl + p.gv === 2 && conDatos(p.liga) && !JUVENIL.test(`${p.liga} ${p.nombreLiga || ''}`) && cuotaMinima(p.minuto, GOLEADORAS.has(p.liga), p.liga, p.gl - p.gv) && !enviados[p.id]);
}
/** Confirmación antes de avisar: el marcador con 2 goles tiene que seguir igual al menos `espera` segundos
 *  (el VAR revisa y anula goles en 1-3 minutos: el 5/12 se avisó un 1-1 de Amed – Alanyaspor y el gol se anuló, era 0-1).
 *  `vistos` guarda {marcador, desde} por partido; devuelve solo los candidatos confirmados. */
export function confirmados(cands, vistos, ahora = Date.now(), espera = Number(process.env.CONFIRMA_S || 180)) {
  const ok = [];
  for (const p of cands) {
    const m = `${p.gl}-${p.gv}`, v = vistos[p.id];
    if (!v || v.marcador !== m) { vistos[p.id] = { marcador: m, desde: ahora }; continue; }
    if (ahora - v.desde >= espera * 1000) ok.push(p);
  }
  return ok;
}
/** Betfair Exchange cobra comisión sobre lo ganado: para ganar lo mismo que en Bet365 a la cuota q hace falta
 *  1 + (q − 1)/(1 − comisión). Comisión de Betfair España: 5 % por defecto (COMISION_BETFAIR para cambiarla). */
export const COMISION_BETFAIR = () => Number(process.env.COMISION_BETFAIR || 0.05);
export const cuotaBetfair = (q) => Math.ceil((1 + (q - 1) / (1 - COMISION_BETFAIR())) * 100) / 100;
/** Tolerancia (10/12/2026): la cuota mínima ya lleva colchón (≈ +4 % en ligas europeas, +5 % en las de ESPN, +3 % en LiveScore),
 *  así que un poco por debajo la apuesta sigue teniendo valor. Hasta un 1,5 % por debajo → importe entero (p. ej. 2,02 con mínima 2,05);
 *  del 1,5 % al 3 % por debajo → medio importe; más abajo, no. */
export const cuotaMedio = entradaDirecto;
export const cuotaAceptable = (q) => Math.ceil(q * 0.97 * 100) / 100;
export function textoAviso(p, b) {
  const q = cuotaMinima(p.minuto, GOLEADORAS.has(p.liga), p.liga, p.gl - p.gv);
  const qm = cuotaMedio(q), sm = p.smarkets?.cuota, h = horquilla();
  // con importes fijos (50/100 €) no hay «medio importe»: por debajo de la cuota de entrada no se apuesta
  const qa = h ? qm : cuotaAceptable(q), bajo = sm && sm < qa;
  return (enPausa('P1T_2GOLES') ? '⏸️ <b>EN PAUSA: solo en papel, NO apuestes</b>. El vigilante ha visto que este método pierde con los resultados reales; se sigue midiendo y vuelve solo cuando mejore.\n' : '') +
    (bajo ? `⛔ <b>HOY NO SE APUESTA</b>: el mercado paga ${c2(sm)} y hace falta ≥ ${c2(qa)}. Por debajo no compensa.\n` : '') +
    `🔴 <b>EN DIRECTO AHORA</b> (${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date())}) · entra en los próximos minutos o déjalo\n` +
    `⚽ <b>DIRECTO 1ª PARTE</b> · ${esc(p.nombreLiga)} · min ${p.minuto}\n<b>${esc(p.local)} ${p.gl}-${p.gv} ${esc(p.visitante)}</b>\n` +
    `Bet365 → En directo → partido → <b>1ª parte – Goles: Más de 2,5</b>\n` +
    `Entra si paga <b>≥ ${c2(qm)}</b> · Importe <b>${eur(stakeDirecto(b))}</b> (${h ? `confianza ${confianza('P1T_2GOLES').toLowerCase()} · ` : ''}ideal ≥ ${c2(q)})\n` +
    (h ? '' : `Entre ${c2(qa)} y ${c2(qm)} también vale, con <b>medio importe</b> (${eur(stakeDirecto(b) / 2)}): la ventaja es menor pero sigue siendo positiva.\n`) +
    `O en <b>Betfair Exchange</b> (Goles 1ª parte 2,5 → A favor de Más) a <b>≥ ${c2(cuotaBetfair(qm))}</b> (ya cuenta la comisión del ${Math.round(100 * COMISION_BETFAIR())} %).\n` +
    (String(p.liga).startsWith('ls.') ? `Liga menor: si Bet365 no la tiene en directo, mírala en Betfair; si no está en ninguna, déjala.\n` : '') +
    (p.smarkets?.cuota ? `📈 Precio de mercado ahora (exchange Smarkets, solo de referencia): <b>${c2(p.smarkets.cuota)}</b>${sm >= qm ? ' ✅ vale: es fácil que Bet365/Betfair la paguen' : sm >= qa ? ' 🟡 un poco por debajo de la ideal: se puede con medio importe' : ' ⚠️ por debajo de la aceptable: probablemente no se pueda'}.\n` : '') +
    (sm ? '' : `⚠️ <b>No he podido comprobar el precio.</b> Casi siempre se paga menos del mínimo: míralo y, si no llega a ${c2(qm)}, no apuestes.\n`) +
    `Si paga menos de ${c2(qa)} o el minuto pasa del 26, déjalo. Apunta la cuota que te den.` +
    fichaDirecto(p, q).map((x) => `\n🔎 ${x}`).join('') +
    (Math.abs(p.gl - p.gv) === 2 ? '\n🔎 Va 2-0: el 3.er gol llega más que con 1-1 (59,6 % frente a 53,5 % en 2024-26); la cuota mínima ya lo tiene en cuenta.'
      : '\n🔎 Va 1-1: el 3.er gol llega menos que con 2-0 (53,5 % frente a 59,6 % en 2024-26); por eso se pide algo más de cuota.');
}

async function main() {
  const file = process.argv[2] || 'enviados-directo.json';
  let env = {}; try { env = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  if (!credenciales().ok && process.env.SIN_TELEGRAM !== '1') { console.error('Faltan TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID: sin ellos no llegan avisos'); process.exitCode = 1; return; }
  const fin = Date.now() + 60000 * Number(process.env.DURACION_MIN || 1), paso = 1000 * Number(process.env.INTERVALO_S || 90);
  const b = Number(process.env.BANCA || 400);
  let vuelta = 0, fallosSeguidos = 0, ultimoLiq = 0, ultimaVersion = Date.now(); const vistos = {};
  // autoactualización (5/12/2026): cada vuelta dura ~6 h; si mientras tanto se publica código nuevo del directo, se sale
  // limpiamente para que el workflow lo cargue y siga (antes una vuelta empezada con la versión vieja seguía 6 h con ella)
  const version = () => { try { return execSync('git rev-parse HEAD:radar-betfair 2>/dev/null', { encoding: 'utf8' }).trim(); } catch { return null; } };
  const inicial = process.env.AUTO_ACTUALIZAR === '1' ? version() : null;
  const REG = process.env.REGISTRO || null;
  const mandados = [];   // partidos ya avisados en esta ejecución (para no repetir con otra fuente)
  const vistosLab = {};   // laboratorio en directo (solo papel): confirmación del marcador como en P1T
  do {
    vuelta++;
    // resultados de los picks enviados (todos los tipos) y resumen del día: cada 10 minutos
    if (REG && process.env.SIN_TELEGRAM !== '1' && Date.now() - ultimoLiq > 10 * 60000) {
      ultimoLiq = Date.now();
      try { await liquidar(REG); } catch (e) { console.log(`liquidador: ${e.message}`); }
      cargarSalud(REG);
      try { const v = aprenderDeResultados(picksDirecto(REG)); console.log(`aprendido de los picks reales (Δlogit por liga): ${JSON.stringify(v)}`); } catch (e) { console.log(`aprendizaje: ${e.message}`); }
    }
    const { partidos, errores } = await partidosFutbolEnJuego(globalThis.fetch, ligasVigiladas());
    // ligas menores con historia en LiveScore (ls.*): una sola llamada; se descartan los partidos que ya da ESPN
    try { partidos.push(...await partidosDeLiveScore(partidos)); } catch (e) { errores.push(`livescore: ${e.message}`); }
    // se olvida el marcador visto de los partidos que ya no son candidatos (gol anulado, 3.er gol, descanso…)
    const cand = candidatos(partidos, env), ids = new Set(cand.map((p) => p.id));
    for (const k of Object.keys(vistos)) if (!ids.has(k)) delete vistos[k];
    const nuevos = confirmados(cand, vistos);
    console.log(`${new Date().toISOString()} · en juego ${partidos.length} · avisos ${nuevos.length}${errores.length ? ` · ligas sin datos ${errores.length}` : ''}`);
    if (vuelta === 1 && errores.length) console.log(errores.slice(0, 5).join('\n'));
    if (process.env.MUESTRA === '1') for (const p of partidos.slice(0, 15)) console.log(`  ${p.nombreLiga}: ${p.local} ${p.gl}-${p.gv} ${p.visitante} · parte ${p.parte} · min ${p.minuto}`);
    for (const p of nuevos) {
      // el mismo partido puede llegar por ESPN y por LiveScore con nombres distintos: un solo aviso
      if (mandados.some((q) => mismoPartido(p, q))) { env[p.id] = Date.now(); console.log(`repetido (ya avisado por otra fuente): ${p.local}-${p.visitante}`); continue; }
      try { p.smarkets = await over25Primera(p.local, p.visitante); } catch (e) { console.log(`smarkets: ${e.message}`); }
      // si el mercado paga menos de la cuota de entrada no hay apuesta: se apunta en papel y no se molesta al usuario
      const smq = p.smarkets?.cuota, qMin = cuotaMinima(p.minuto, GOLEADORAS.has(p.liga), p.liga, p.gl - p.gv);
      if (smq && smq < cuotaMedio(qMin)) {
        env[p.id] = Date.now(); mandados.push({ local: p.local, visitante: p.visitante, gl: p.gl, gv: p.gv });
        console.log(`sin apuesta (el mercado paga ${smq} y hace falta ${cuotaMedio(qMin)}): ${p.local}-${p.visitante}`);
        if (REG && process.env.SIN_TELEGRAM !== '1') { anotar(REG, [{ ...deDirecto(p, qMin, b), papel: true, importe: 0 }]); sincronizar(REG, `Directo en papel ${p.local}-${p.visitante}`); }
        continue;
      }
      // en pausa no se manda nada: solo se apunta en papel para seguir midiéndolo
      if (enPausa('P1T_2GOLES')) {
        env[p.id] = Date.now(); mandados.push({ local: p.local, visitante: p.visitante, gl: p.gl, gv: p.gv });
        console.log(`en pausa (solo papel): ${p.local}-${p.visitante}`);
        if (REG && process.env.SIN_TELEGRAM !== '1') { anotar(REG, [{ ...deDirecto(p, qMin, b), papel: true, importe: 0 }]); sincronizar(REG, `Directo en papel ${p.local}-${p.visitante}`); }
        continue;
      }
      const num = REG ? siguienteNumero(REG) : null;
      const t = (num ? `🔢 <b>Pick nº ${num} de hoy</b>\n` : '') + textoAviso(p, b); console.log(t.replace(/<[^>]+>/g, ''));
      // solo se da por avisado si llegó: si Telegram falla, se reintenta en la siguiente vuelta (si aún está en minuto)
      if (process.env.SIN_TELEGRAM === '1' || await enviarTelegram(t)) {
        const msg = ultimoId;
        env[p.id] = Date.now(); mandados.push({ local: p.local, visitante: p.visitante, gl: p.gl, gv: p.gv });
        if (REG && process.env.SIN_TELEGRAM !== '1') { const r = { ...deDirecto(p, cuotaMinima(p.minuto, GOLEADORAS.has(p.liga), p.liga, p.gl - p.gv), b), ...(msg ? { msg } : {}) }; anotar(REG, [{ ...r, ...(num ? { num } : {}) }]); sincronizar(REG, `Aviso directo ${p.local}-${p.visitante}`); }
      }
      else { fallosSeguidos++; if (fallosSeguidos >= 5) { console.error('Telegram falla una y otra vez'); process.exitCode = 1; } }
    }
    // laboratorio en directo: estados aprobados con precios reales de Polymarket, SOLO EN PAPEL (sin Telegram ni importe)
    if (process.env.LAB_DIRECTO !== '0') {
      const cl = candidatosLab(partidos, env, GOLEADORAS), il = new Set(cl.map((p) => p.id));
      for (const k of Object.keys(vistosLab)) if (!il.has(k)) delete vistosLab[k];
      for (const p of confirmados(cl, vistosLab)) {
        env[`lab-${p.lab.especialista}-${p.id}`] = Date.now(); console.log(textoLab(p));
        if (REG && process.env.SIN_TELEGRAM !== '1') { anotar(REG, [deLaboratorio(p)]); sincronizar(REG, `Laboratorio (papel) ${p.local}-${p.visitante}`); }
      }
    }
    for (const [k, v] of Object.entries(env)) if (Date.now() - v > 2 * 86400000) delete env[k];
    fs.writeFileSync(file, JSON.stringify(env));
    if (Date.now() + paso >= fin) break;
    if (inicial && Date.now() - ultimaVersion > 10 * 60000) {
      ultimaVersion = Date.now();
      try {
        execSync('git fetch -q --depth 1 origin main', { stdio: 'ignore', timeout: 60000 });
        const nueva = execSync('git rev-parse FETCH_HEAD:radar-betfair', { encoding: 'utf8' }).trim();
        if (nueva && nueva !== inicial) { console.log(`código nuevo del directo (${nueva.slice(0, 8)}): se recarga`); fs.writeFileSync('actualizar', nueva); break; }
      } catch (e) { console.log(`comprobar versión: ${e.message.split('\n')[0]}`); }
    }
    await new Promise((r) => setTimeout(r, paso));
  } while (true);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
