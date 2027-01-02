#!/usr/bin/env node
// Béisbol y tiempo → total de carreras, ANTES del partido. Siete reglas congeladas (26, 29, 30 y 31/12/2026 y 1/01/2027):
//  · frío:   universitario de EE. UU. con ≤ 10 °C previstos (scripts/comite/beisbol_universitario: 396 apuestas 2024-26, 63,0 %, +17,8 %, z 3,92;
//            con la previsión del día antes 490, 61,8 %, +15,3 %, z 3,73). EN PAUSA desde el 29/12/2026: el tramo de 2026 pidió el tiempo en ciudades
//            equivocadas (ESPN no daba el estado); 2024-25 está bien (+18 %, n 307) pero son los años de elección.
//  · viento: primavera de la MLB, ≥ 6 mph en contra del bateador (scripts/comite/hockey_beisbol: 142 apuestas 2020-25, 70,8 %, +33,8 %, z 4,69).
//  · calor:  MLB en temporada, campo abierto, unos 14 °F (8 °C) o más por encima de lo normal en ese campo y mes → MÁS carreras
//            (scripts/comite/verano: +15,6 % a ciegas 2024-26, n 265, z 2,74; con la previsión de la víspera +14,3 %, n 342; con otro modelo,
//            GFS, +16,2 %, n 202, z 2,53; Kalshi 2026 a precio real +15,9 %, n 133). ACTIVA. Flojea: 2018, 2021 y 2024 salen a cero o en negativo.
//            Usa SIEMPRE la previsión de hace un día (previous_day1), la misma que se examinó: así el dato no cambia entre una pasada y otra.
//  · raro:   universitario con 7,8 °C o más POR DEBAJO de lo normal en ese campo y esas fechas → Menos (scripts/comite/temperatura_rara: previsión real de la
//            víspera, 2024-26, +20,9 % a la cuota de apertura, n 168, z 2,97; por día z 2,62; los tres años en verde). ACTIVA con 50 €. Usa el GFS
//            original de la víspera (gfs_campos.py) y el clima 2000-19. Se para si con n ≥ 40 el rendimiento a la cuota mínima baja del −10 %.
//  · vuelo:  MLB en temporada, campo abierto: 3 × (viento hacia fuera − lo normal, mph) + 0,33 × (temperatura − lo normal, °F) ≥ 29,7 → MÁS (scripts/comite/
//            temperatura_rara/PROTOCOLO_2.md: previsión real de la víspera, a la apertura, +7,6 %, n 1.115, z 2,73; 2021-26 +4,7 %; pasa los 7 intentos de tumbarla).
//            ACTIVA con 50 €. Mismo dato que el examen: GFS original (gfs_campos.py). Si el calor ya avisó de ese partido, no repite.
//  · contra: universitario, viento previsto 10 mph o más EN CONTRA respecto a lo normal en ese campo y esas fechas → Menos (scripts/comite/viento_uni: previsión real
//            de la víspera, 2024-26, 71 campos, +29,5 %, n 192, z por día 4,49; en los campos no mirados antes +31,4 %, n 148; a la cuota real de apertura +30,1 %;
//            pasa los ocho intentos de tumbarla). ACTIVA con 50 €. Si el frío raro ya avisó de ese partido, no repite. Misma parada que el raro.
//  · suma:   universitario, viento raro / 10 mph + temperatura rara / 7,8 °C ≤ −1 sin que ninguna llegue sola a su corte → Menos (scripts/comite/suma_tiempo, 1/01/2027:
//            2024-26 +26,7 %, n 234, z 4,71; 2026 a ciegas +19,6 %, n 54; con las normales de este motor +17,8 %, n 239, z 3,23; pasa los siete intentos de
//            tumbarla). ACTIVA con 50 €. Si el frío raro o el viento en contra ya avisaron de ese partido, no repite. Misma parada que el raro.
//  · formula: universitario, línea alta + temperatura rara + viento raro en una sola cuenta (carreras de más o de menos que espera frente a la línea) ≤ −1 → Menos
//            (scripts/comite/linea_rara, 1/01/2027: fuera de su año +23 / +18 / +20 % sin los que ya avisan las otras, n 648). EN PAPEL: las piezas se eligieron viendo
//            los tres años y el único examen limpio (2023) tiene pocas apuestas. Pasa a dinero con ≥ 60 nuevas de 2027, ROI ≥ 5 % y z ≥ 1; se cierra con ≥ 100 y ROI ≤ 0.
//  · primavera: pretemporada de la MLB, la misma fórmula con el centro de la línea de esta liga (scripts/comite/linea_rara_primavera, 1/01/2027: copiada del universitario sin
//            tocar un número, 2021-25 +20,7 %, n 228, z por día 3,20, los cinco años en verde; pasa los seis intentos de tumbarla). ACTIVA con 50 €. Misma parada que el raro.
// Avisa entre 1 y 7 horas antes (el calor y el vuelo, entre 3 y 32: a la apertura +5,3 % y al cierre −0,1 %; el raro, el contra y la suma, entre 2 y 30: la línea baja tras abrir y a la apertura ganan 5-7 puntos más que al cierre), con la previsión de ese momento. En pausa solo apunta en papel. Uso: node src/beisbol-tiempo.mjs <libro> [--prueba]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { anotar, leer, guardar, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { cuando } from './nfl-viento.mjs';
import { betfairCara, comparar, dondeOtro } from './donde.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

/** Aciertos prudentes (60-70 % de la ventaja medida); la cuota mínima deja al menos un 3 %. De más segura a menos. */
export const REGLAS = {
  frio: { est: 'BEISBOL_FRIO', titulo: 'BÉISBOL CON FRÍO', ico: '🥶', liga: 'college-baseball', nombre: 'Béisbol universitario de EE. UU. (NCAA)', ruta: 'Béisbol → NCAA', max: 10,
    escalera: [{ puntos: 2, cuotaMin: 1.45, acierto: 72 }, { puntos: 1, cuotaMin: 1.57, acierto: 66 }, { puntos: 0, cuotaMin: 1.73, acierto: 60 }] },
  // Aciertos del raro: los de un partido cualquiera (67, 61 y 54 %) + un TERCIO de la ventaja vista (77, 70 y 64 %)
  raro: { est: 'BEISBOL_RARO', titulo: 'FRÍO RARO EN EL BÉISBOL', ico: '🧊', liga: 'college-baseball', nombre: 'Béisbol universitario de EE. UU. (NCAA)', ruta: 'Béisbol → NCAA', horas: [2, 30], corte: -7.8,
    escalera: [{ puntos: 2, cuotaMin: 1.47, acierto: 70 }, { puntos: 1, cuotaMin: 1.61, acierto: 64 }, { puntos: 0, cuotaMin: 1.80, acierto: 57 }] },
  // Aciertos del contra: los de un partido cualquiera (67, 61 y 54 %) + un TERCIO de la ventaja vista (81, 75 y 69 %)
  contra: { est: 'BEISBOL_CONTRA', titulo: 'VIENTO EN CONTRA EN EL BÉISBOL', ico: '🌬️', liga: 'college-baseball', nombre: 'Béisbol universitario de EE. UU. (NCAA)', ruta: 'Béisbol → NCAA', horas: [2, 30], corte: -10,
    // 2/01/2027: primero +1 (a la cuota mínima gana más que +2 en las 3 épocas, +16,6 % frente a +13,1 %, con la misma mala racha)
    escalera: [{ puntos: 1, cuotaMin: 1.58, acierto: 65 }, { puntos: 2, cuotaMin: 1.45, acierto: 71 }, { puntos: 0, cuotaMin: 1.75, acierto: 59 }] },
  // Aciertos de la suma: los de un partido cualquiera (67, 61 y 54 %) + un TERCIO de la ventaja vista (78, 74 y 68 %), un punto menos
  suma: { est: 'BEISBOL_SUMA', titulo: 'VIENTO Y FRÍO EN EL BÉISBOL', ico: '🌬️', liga: 'college-baseball', nombre: 'Béisbol universitario de EE. UU. (NCAA)', ruta: 'Béisbol → NCAA', horas: [2, 30], corte: -1,
    escalera: [{ puntos: 2, cuotaMin: 1.48, acierto: 70 }, { puntos: 1, cuotaMin: 1.59, acierto: 65 }, { puntos: 0, cuotaMin: 1.78, acierto: 58 }] },
  // Aciertos de la fórmula: los de un partido cualquiera (67, 61 y 54 %) + un TERCIO de la ventaja vista (76, 72 y 66 %). coef: [fijo, por carrera de línea sobre 12,8, por 5 °C raros, por 10 mph raros]
  formula: { est: 'BEISBOL_FORMULA', titulo: 'LÍNEA DEMASIADO ALTA EN EL BÉISBOL', ico: '📐', liga: 'college-baseball', nombre: 'Béisbol universitario de EE. UU. (NCAA)', ruta: 'Béisbol → NCAA', horas: [2, 30], corte: -1, coef: [-0.1448, -0.4397, 0.5422, 1.3194],
    escalera: [{ puntos: 2, cuotaMin: 1.48, acierto: 70 }, { puntos: 1, cuotaMin: 1.59, acierto: 65 }, { puntos: 0, cuotaMin: 1.78, acierto: 58 }] },
  // Aciertos: los de un partido cualquiera de pretemporada (65, 59 y 52 %) + un TERCIO de la ventaja vista (74, 70 y 63 %)
  primavera: { est: 'BEISBOL_PRIMAVERA', titulo: 'PRETEMPORADA DE LA MLB', ico: '🌵', liga: 'mlb', nombre: 'MLB, partidos de primavera', ruta: 'Béisbol → MLB pretemporada', horas: [1, 14], corte: -1, coef: [-0.1448, -0.4397, 0.5422, 1.3194],
    // 2/01/2027: primero +1 (+14,4 % frente a +11,3 %, más en las 2 épocas y menor racha mala)
    escalera: [{ puntos: 1, cuotaMin: 1.64, acierto: 63 }, { puntos: 2, cuotaMin: 1.52, acierto: 68 }, { puntos: 0, cuotaMin: 1.84, acierto: 56 }] },
  viento: { est: 'BEISBOL_VIENTO', titulo: 'VIENTO EN EL BÉISBOL', ico: '🌬️', liga: 'mlb', nombre: 'MLB, partidos de primavera', ruta: 'Béisbol → MLB pretemporada', min: 6,
    escalera: [{ puntos: 2, cuotaMin: 1.35, acierto: 77 }, { puntos: 1, cuotaMin: 1.45, acierto: 71 }, { puntos: 0, cuotaMin: 1.65, acierto: 64 }] },
  // Aciertos del calor: normales + un TERCIO de la ventaja vista en 2011-26 (vistos 76, 69 y 60 %; un total cualquiera, 70, 61 y 51 %)
  calor: { est: 'BEISBOL_CALOR', titulo: 'CALOR EN EL BÉISBOL', ico: '☀️', liga: 'mlb', nombre: 'MLB (béisbol de EE. UU.)', ruta: 'Béisbol → MLB', mas: true, horas: [3, 32], coef: [-0.04668, 0.00156, 0.01414], corte: 0.1522,
    // 2/01/2027: mínimas para la línea bien redondeada (ver `normal`); con 9 pedía Más de 6,5 a 1,43 cuando pagan 1,33
    escalera: [{ puntos: -2, cuotaMin: 1.45, acierto: 71 }, { puntos: -1, cuotaMin: 1.66, acierto: 62 }, { puntos: 0, cuotaMin: 1.93, acierto: 53 }] },
  // Campo propio (en papel): cada campo con su propio viento; aciertos normales (69, 61 y 52 %) + un TERCIO de la ventaja vista (75, 67 y 59 %)
  propio: { est: 'BEISBOL_PROPIO', titulo: 'VIENTO DE CADA CAMPO EN EL BÉISBOL', ico: '🧭', liga: 'mlb', nombre: 'MLB (béisbol de EE. UU.)', ruta: 'Béisbol → MLB', horas: [3, 32],
    escalera: [{ puntos: 2, cuotaMin: 1.45, acierto: 71 }, { puntos: 1, cuotaMin: 1.63, acierto: 63 }, { puntos: 0, cuotaMin: 1.91, acierto: 54 }] },
  // Aciertos del vuelo: normales (70, 61 y 51 %) + un TERCIO de la ventaja vista (74, 65 y 58 %)
  vuelo: { est: 'BEISBOL_VUELO', titulo: 'VIENTO A FAVOR EN EL BÉISBOL', ico: '💨', liga: 'mlb', nombre: 'MLB (béisbol de EE. UU.)', ruta: 'Béisbol → MLB', mas: true, horas: [3, 32], corte: 29.7,
    escalera: [{ puntos: -2, cuotaMin: 1.44, acierto: 72 }, { puntos: -1, cuotaMin: 1.66, acierto: 62 }, { puntos: 0, cuotaMin: 1.91, acierto: 54 }] } };
/** Campos abiertos de la MLB para el vuelo: [sede, latitud, longitud, orientación, {mes: [temperatura °F, viento hacia fuera mph] normales del GFS}]. */
const VUELO = JSON.parse(fs.readFileSync(new URL('./beisbol-mlb-vuelo.json', import.meta.url), 'utf8'));
/** Campos universitarios con orientación comprobada: { equipo: [campo, latitud, longitud, orientación, normales del viento hacia fuera por día (19 UTC), ídem (23 UTC), temperatura normal °C (19 UTC), ídem (23 UTC)] }. */
const CONTRA = JSON.parse(fs.readFileSync(new URL('./beisbol-uni-viento.json', import.meta.url), 'utf8'));
/** Campos abiertos de la MLB: [sede, latitud, longitud, orientación, temperatura normal (°F) por mes]. Los de techo móvil quedan fuera. */
const CAMPOS = JSON.parse(fs.readFileSync(new URL('./beisbol-mlb-campos.json', import.meta.url), 'utf8'));
/** Campos de la pretemporada de la MLB: centro = línea media; { sede: [campo, latitud, longitud, orientación, viento hacia fuera normal por día desde el día 50, temperatura normal °C ídem] }. */
const PRIMAVERA = JSON.parse(fs.readFileSync(new URL('./beisbol-primavera.json', import.meta.url), 'utf8'));
const PARQUES = JSON.parse(fs.readFileSync(new URL('./beisbol-parques.json', import.meta.url), 'utf8'));
/** Casa real de cada equipo universitario (sede con ciudad y estado más usada en 2024-25): ESPN dejó de dar el estado en 2026. */
const CASAS = JSON.parse(fs.readFileSync(new URL('./beisbol-uni-estadios.json', import.meta.url), 'utf8'));
/** Clima 2000-19 de cada campo universitario: décimas de °C cada 5 días y 3 horas, y el ajuste por hora UTC entre los dos modelos. */
const NORMALES = JSON.parse(fs.readFileSync(new URL('./beisbol-uni-normales.json', import.meta.url), 'utf8'));
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/baseball', CORE = 'https://sports.core.api.espn.com/v2/sports/baseball/leagues';
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const js = async (f, u) => { const r = await f(u, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u.split('?')[0]}`); return r.json(); };
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
/** Componente del viento hacia fuera (mph): negativa = en contra del bateador. dir = de dónde sopla. */
export const haciaFuera = (v, dir, grados) => v * Math.cos(((dir + 180 - grados) * Math.PI) / 180);
/** Media de 3 horas desde el inicio + 30 min (como en el estudio del frío). */
export function mediaTemp(h, inicio) {
  const i = h?.time?.indexOf(new Date(Date.parse(inicio) + 30 * 60e3).toISOString().slice(0, 13) + ':00') ?? -1; if (i < 0) return null;
  const x = h.temperature_2m.slice(i, i + 3).filter((v) => v != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
}
/** Hora más cercana al inicio (como en el estudio del viento). */
export function vientoEn(h, inicio, grados) {
  const i = h?.time?.indexOf(new Date(Math.round(Date.parse(inicio) / 3600e3) * 3600e3).toISOString().slice(0, 13) + ':00') ?? -1;
  return i < 0 || h.wind_speed_10m[i] == null || h.wind_direction_10m[i] == null ? null : haciaFuera(h.wind_speed_10m[i], h.wind_direction_10m[i], grados);
}
const previsiones = new Map();
async function prevision(f, lat, lon) {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (!previsiones.has(k)) previsiones.set(k, js(f, `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=mph&timezone=UTC&forecast_days=3`).then((d) => d.hourly).catch(() => null));
  return previsiones.get(k);
}
const vispera = new Map();
/** Previsión que había un día antes para la hora de inicio: { temp °F, viento hacia fuera en mph }. */
async function deVispera(f, [, lat, lon, grados], inicio) {
  const k = `${lat},${lon}`, u = `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m_previous_day1,wind_speed_10m_previous_day1,wind_direction_10m_previous_day1&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=UTC&forecast_days=3`;
  if (!vispera.has(k)) vispera.set(k, js(f, u).then((d) => d.hourly).catch(() => null));
  const h = await vispera.get(k), i = h?.time?.indexOf(inicio.slice(0, 13) + ':00') ?? -1; if (i < 0) return null;
  const [t, v, d] = ['temperature_2m', 'wind_speed_10m', 'wind_direction_10m'].map((c) => h[`${c}_previous_day1`]?.[i]);
  return t == null || v == null || d == null ? null : { temp: t, fuera: haciaFuera(v, d, grados) };
}
/** Temperatura normal (°C) en ese sitio, fecha y hora, ya ajustada a la previsión GFS; null sin campo a menos de 40 km o fuera de temporada. */
export function normalDe(lat, lon, inicio, N = NORMALES) {
  const km = (c) => Math.hypot((c[0] - lat) * 110.5, (c[1] - lon) * 111.3 * Math.cos((lat * Math.PI) / 180)), c = N.campos.reduce((a, b) => (km(b) < km(a) ? b : a)); if (km(c) > 40) return null;
  const t = new Date(inicio), h0 = t.getUTCHours() + t.getUTCMinutes() / 60, h = h0 < 9.5 ? h0 + 24 : h0, l = new Date(+t - 8 * 3600e3), d = Math.floor((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.UTC(l.getUTCFullYear(), 0, 0)) / 86400e3);
  const [d0, paso, n] = N.dias, i = Math.round((d - d0) / paso); if (i < 0 || i >= n) return null;
  const j = N.horas.reduce((a, x, k) => (Math.abs(x - h) < Math.abs(N.horas[a] - h) ? k : a), 0); return c[2][i * N.horas.length + j] / 10 + (N.ajuste[t.getUTCHours()] ?? N.media);
}
let gfs;
const leerGfs = () => (gfs ??= (() => { try { return JSON.parse(fs.readFileSync(process.env.GFS_CAMPOS || 'gfs_campos.json', 'utf8')); } catch { return { horas: {}, mlb: {} }; } })());
/** Hora del GFS: la más cercana; las y media, a la hora par (igual que en el examen). */
const horaGfs = (inicio) => { const x = Date.parse(inicio) / 3600e3, m = Math.floor(x); return new Date((x - m > 0.5 || (x - m === 0.5 && m % 2) ? m + 1 : m) * 3600e3).toISOString().slice(0, 13); };
/** Índice de vuelo de un partido de la MLB con el GFS de la víspera; null si falta el dato, el campo o el mes. */
export function vueloDe(local, inicio, G = leerGfs(), V = VUELO) {
  const mes = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric' }).format(new Date(inicio))), n = V[local]?.[4]?.[mes], w = G.mlb?.[horaGfs(inicio)]?.[local];
  return !n || !w ? null : { valor: 3 * (w[1] - n[1]) + 0.33 * (w[0] - n[0]), temp: w[0], sobra: w[0] - n[0], fuera: w[1], normal: n[1] };
}
/** Modelo «campo propio» congelado el 1/01/2027 (scripts/comite/ola5/adelantador): carreras de más o de menos que esperan el viento y la temperatura de ese campo. */
const PROPIO = JSON.parse(fs.readFileSync(new URL('./beisbol-mlb-propio.json', import.meta.url), 'utf8'));
export const campoPropio = (sede) => { const a = norm(sede); return a ? Object.keys(PROPIO.campos).find((k) => { const b = norm(PROPIO.campos[k].nombre); return a.includes(b) || b.includes(a); }) || null : null; };
export function propioDe(k, inicio, G = leerGfs()) {
  const mes = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric' }).format(new Date(inicio))), c = PROPIO.campos[k], n = c?.normal_mes_TempF_u_v[mes], w = G.propio?.[horaGfs(inicio)]?.[k]; if (!n || !w) return null;
  const az = c.orientacion * Math.PI / 180, dt = w[0] - n[0], du = w[1] - n[1], dv = w[2] - n[2], dw = du * Math.sin(az) + dv * Math.cos(az), [a0, a, b, x] = PROPIO.comunes;
  return { valor: a0 + a * dw / 5 + b * dt / 10 + x * dw * dt / 50 + c.coef_u * du / 5 + c.coef_v * dv / 5 + c.coef_t * dt / 10, temp: w[0], dt, dw, fuera: w[1] * Math.sin(az) + w[2] * Math.cos(az), normal: n[1] * Math.sin(az) + n[2] * Math.cos(az) };
}
/** Casilla de las normales: 0 = tarde (19 UTC), 1 = noche (23 UTC), y día desde el 9 de febrero. */
const casilla = (inicio) => { const t = new Date(inicio), h = t.getUTCHours() + (t.getUTCHours() < 9.5 ? 24 : 0), l = new Date(+t - 8 * 3600e3); return { tarde: h < 21 ? 0 : 1, dia: Math.floor((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.UTC(l.getUTCFullYear(), 0, 0)) / 86400e3) - 40 }; };
/** Viento hacia fuera (mph) menos lo normal en ese campo universitario, con el GFS de la víspera; null si falta el dato, el campo o la fecha. */
export function contraDe(equipo, inicio, G = leerGfs(), V = CONTRA) {
  const c = V[equipo], w = G.uni?.[horaGfs(inicio)]?.[equipo]; if (!c || w == null) return null;
  const { tarde, dia } = casilla(inicio), n = c[4 + tarde][dia];
  return n == null ? null : { valor: w - n, fuera: w, normal: n };
}
/** Viento y temperatura raros sumados (−1 = lo que frena la bola uno de los dos cortes activos); null si falta algún dato. */
export function sumaDe(equipo, inicio, G = leerGfs(), V = CONTRA) {
  const v = contraDe(equipo, inicio, G, V), t = G.uniT?.[horaGfs(inicio)]?.[equipo]; if (!v || t == null) return null;
  const { tarde, dia } = casilla(inicio), n = V[equipo][6 + tarde]?.[dia]; return n == null ? null : { ...v, valor: v.valor / 10 + (t - n) / 7.8, temp: t, sobra: t - n };
}
/** Temperatura (°C) que el GFS de la víspera (pasada de las 12 UTC, leída del original por gfs_campos.py) da en ese campo a la hora de inicio. El atajo de
 *  Open-Meteo se probó el 30/12/2026 y no vale: solo coincide en 22 de 30 avisos. Sin fichero, sin dato o con una pasada que no toca → null (no avisa). */
export function gfsVispera(lat, lon, inicio, G = leerGfs(), N = NORMALES) {
  const km = (c) => Math.hypot((c[0] - lat) * 110.5, (c[1] - lon) * 111.3 * Math.cos((lat * Math.PI) / 180)); let i = 0; N.campos.forEach((c, k) => { if (km(c) < km(N.campos[i])) i = k; }); if (km(N.campos[i]) > 40) return null;
  return G.horas?.[horaGfs(inicio)]?.[i] ?? null;
}
/** Carreras de más (o de menos) que la fórmula congelada espera frente a la línea. Sin viento conocido, cuenta 0, como en el estudio. */
export const formulaDe = (total, sobra, viento = 0, [a, l, t, v] = REGLAS.formula.coef, centro = 12.8) => a + l * (total - centro) + (t * sobra) / 5 + (v * Math.max(-20, Math.min(20, viento ?? 0))) / 10;
/** Campo de pretemporada por su nombre (ESPN a veces usa el antiguo o uno más corto). */
const ALIAS = { hammondstadium: 'leehealthsportscomplex', leecountysportscomplex: 'leehealthsportscomplex', theballparkofthepalmbeaches: 'cactiparkofthepalmbeaches', fitteamballparkofthepalmbeaches: 'cactiparkofthepalmbeaches', rogerdeanstadium: 'rogerdeanchevroletstadium', jokermarchantstadium: 'publixfieldatjokermarchantstadium' };
export function campoPrimavera(nombre, V = PRIMAVERA.campos) { const a = norm(nombre), b = ALIAS[a] || a; return a ? Object.keys(V).find((k) => { const c = norm(V[k][0]); return c === b || (b.length > 8 && (c.includes(b) || b.includes(c))); }) ?? null : null; }
/** Temperatura y viento raros de un partido de pretemporada con el GFS de la víspera; null si falta algo. */
export function primaveraDe(sede, inicio, G = leerGfs(), V = PRIMAVERA) {
  const c = V.campos[sede], w = G.prim?.[horaGfs(inicio)]?.[sede]; if (!c || !w) return null; const l = new Date(Date.parse(inicio) - 8 * 3600e3), d = Math.floor((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.UTC(l.getUTCFullYear(), 0, 0)) / 86400e3) - V.dia0, nv = c[4][d], nt = c[5][d];
  return nv == null || nt == null ? null : { temp: w[0], sobra: w[0] - nt, fuera: w[1], normal: nv, valor: w[1] - nv, con: (total) => formulaDe(total, w[0] - nt, w[1] - nv, REGLAS.primavera.coef, V.centro) };
}
/** Empuje previsto de la línea (carreras) por el calor y el viento; null si el campo o el mes no tienen normal. */
export function empuje(campo, inicio, w, R = REGLAS.calor) {
  const mes = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric' }).format(new Date(inicio))), n = campo?.[4]?.[mes];
  return n == null || !w ? null : { valor: R.coef[0] + R.coef[1] * w.fuera + R.coef[2] * (w.temp - n), sobra: w.temp - n };
}
/** Total de apertura (mediana de casas); si ninguna lo da, null. */
export function aperturaDe(items) { return totalDe((items || []).map((o) => ({ provider: o.provider, overUnder: o.open?.total?.american }))); }
const ESTADOS = Object.fromEntries('AL:Alabama,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,FL:Florida,GA:Georgia,HI:Hawaii,ID:Idaho,IL:Illinois,IN:Indiana,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,ME:Maine,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,OK:Oklahoma,OR:Oregon,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming,DC:District of Columbia'.split(',').map((x) => x.split(':')));
const lugares = new Map();
async function lugar(f, ciudad, estado) {
  const k = `${ciudad}|${estado}`; if (!ciudad || !estado) return null;
  if (!lugares.has(k)) lugares.set(k, js(f, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(ciudad)}&count=20&countryCode=US`).then((d) => (d.results || []).find((x) => x.admin1 === (ESTADOS[estado] || estado)) || null).catch(() => null));
  return lugares.get(k);
}
/** Total de carreras previo (mediana de casas, sin las «Live»). */
export function totalDe(items) {
  const x = (items || []).filter((o) => !/live/i.test(o.provider?.name || '')).map((o) => Number(o.overUnder)).filter((t) => t >= 5 && t <= 30).sort((a, b) => a - b);
  return x.length ? x[Math.floor((x.length - 1) / 2)] : null;
}
/** Partidos de una liga que empiezan dentro de [min, max] horas, sin techo. */
export async function proximos(liga, ahora, f = globalThis.fetch, min = 1, max = 7) {
  const V = new Map();
  for (const d of new Set([ymd(ahora - 12 * 3600e3), ymd(ahora), ymd(+ahora + 12 * 3600e3), ymd(+ahora + max * 3600e3)])) for (const e of (await js(f, `${ESPN}/${liga}/scoreboard?dates=${d.replace(/-/g, '')}&limit=400`)).events || []) V.set(e.id, e);
  return [...V.values()].flatMap((e) => { const c = e.competitions?.[0], h = (Date.parse(e.date) - ahora) / 3600e3, eq = (l) => c?.competitors?.find((x) => x.homeAway === l)?.team;
    return c && h >= min && h <= max && e.status?.type?.state === 'pre' && c.venue?.indoor !== true && eq('home') && eq('away') ? [{ id: String(e.id), inicio: new Date(e.date).toISOString(), tipo: e.season?.type, local: eq('home').displayName, localId: eq('home').id, visitante: eq('away').displayName, sede: c.venue, neutral: !!c.neutralSite, odds: c.odds }] : []; });
}
/** Reglas que deciden solo con el tiempo: pueden avisar aunque ESPN no publique la línea. */
export const SIN_LINEA = new Set(['raro', 'contra', 'suma']);
const linea = async (f, liga, p) => totalDe((p.odds || []).map((o) => ({ ...o }))) ?? totalDe((await js(f, `${CORE}/${liga}/events/${p.id}/competitions/${p.id}/odds`).catch(() => ({}))).items);
export async function buscar(clave, ahora = Date.now(), f = globalThis.fetch, log = console.log) {
  const R = REGLAS[clave], P = await proximos(R.liga, ahora, f, ...(R.horas || [])), out = [], C = { partidos: P.length, conSitio: 0, cumplen: 0, conLinea: 0 };
  for (const p of P) {
    let dato = null;
    if (clave === 'calor') {
      if (p.tipo !== 2 || p.neutral) continue; const c = CAMPOS[p.local]; if (!c) continue;
      const a = norm(p.sede?.fullName), b = norm(c[0]); if (!a || !(a.includes(b) || b.includes(a))) { log(`otra sede, se deja: ${p.local} en ${p.sede?.fullName}`); continue; } C.conSitio++;
      const w = await deVispera(f, c, p.inicio), e = empuje(c, p.inicio, w); if (!e || e.valor < R.corte) continue; dato = w.temp; p.sobra = Math.round(e.sobra * 5 / 9 * 10) / 10; p.ciudad = c[0];
    } else if (clave === 'vuelo') {
      if (p.tipo !== 2 || p.neutral) continue; const c = VUELO[p.local]; if (!c) continue;
      const a = norm(p.sede?.fullName), b = norm(c[0]); if (!a || !(a.includes(b) || b.includes(a))) { log(`otra sede, se deja: ${p.local} en ${p.sede?.fullName}`); continue; } C.conSitio++;
      const w = vueloDe(p.local, p.inicio); if (!w || w.valor < R.corte) continue; dato = w.fuera; p.sobra = Math.round(w.sobra * 5 / 9 * 10) / 10; p.grados = Math.round((w.temp - 32) * 5 / 9); p.normal = w.normal; p.ciudad = c[0];
    } else if (clave === 'propio') {
      if (p.tipo !== 2 || p.neutral) continue; const k = campoPropio(p.sede?.fullName); if (!k) continue; C.conSitio++;
      const w = propioDe(k, p.inicio); if (!w || w.valor > PROPIO.corte_menos) continue; dato = w.fuera; p.normal = w.normal; p.grados = Math.round((w.temp - 32) * 5 / 9); p.sobra = Math.round(w.dt * 5 / 9 * 10) / 10; p.ciudad = PROPIO.campos[k].nombre;
      const it = (await js(f, `${CORE}/${R.liga}/events/${p.id}/competitions/${p.id}/odds`).catch(() => ({}))).items; p.extra = { previsto: Math.round(w.valor * 100) / 100, apertura: aperturaDe(it), casas: casasDe(it) };
    } else if (clave === 'primavera') {
      if (p.tipo !== 1) continue; const c = campoPrimavera(p.sede?.fullName); if (!c) { log(`campo sin datos: ${p.sede?.fullName}`); continue; } C.conSitio++;
      const w = primaveraDe(c, p.inicio); if (!w) continue; const to = await linea(f, R.liga, p); if (!(to > 0)) { log(`sin línea: ${p.visitante} @ ${p.local}`); continue; }
      const v = w.con(to); if (v > R.corte) continue; dato = w.fuera; p.normal = w.normal; p.grados = Math.round(w.temp); p.sobra = Math.round(w.sobra * 10) / 10; p.ciudad = PRIMAVERA.campos[c][0]; p.extra = { formula: Math.round(v * 100) / 100, viento: Math.round(w.valor * 10) / 10, campo: PRIMAVERA.campos[c][0], casas: casasDe((await js(f, `${CORE}/${R.liga}/events/${p.id}/competitions/${p.id}/odds`).catch(() => ({}))).items) };
    } else if (clave === 'contra' || clave === 'suma') {
      const c = !p.neutral && CONTRA[p.localId]; if (!c) continue; const a = norm(p.sede?.fullName), b = norm(c[0]);
      if (a && !(a.includes(b) || b.includes(a))) { log(`otra sede, se deja: ${p.local} en ${p.sede?.fullName}`); continue; } C.conSitio++;
      const w = (clave === 'suma' ? sumaDe : contraDe)(p.localId, p.inicio); if (!w || w.valor > R.corte) continue; dato = w.fuera; p.normal = w.normal; p.ciudad = c[0]; if (clave === 'suma') { p.grados = Math.round(w.temp); p.sobra = Math.round(w.sobra * 10) / 10; }
    } else if (clave === 'frio' || clave === 'raro' || clave === 'formula') {
      let a = p.sede?.address; if (!a?.city && p.neutral) { log(`campo neutral sin sede, se deja: ${p.visitante} @ ${p.local}`); continue; } if (!a?.city) a = (await js(f, `${CORE}/${R.liga}/seasons/${new Date(ahora).getUTCFullYear()}/teams/${p.localId}`).catch(() => ({}))).venue?.address;
      let g = await lugar(f, a?.city, a?.state); const h = !g && !p.neutral && CASAS[p.localId];
      if (h) { g = { latitude: h[0], longitude: h[1] }; const [city, state] = h[2].split(', '); a = { city, state }; }
      if (!g) continue; C.conSitio++;
      if (clave === 'formula') {
        const n = normalDe(g.latitude, g.longitude, p.inicio), w = gfsVispera(g.latitude, g.longitude, p.inicio); if (n == null || w == null) continue;
        const it = (await js(f, `${CORE}/${R.liga}/events/${p.id}/competitions/${p.id}/odds`).catch(() => ({}))).items || [], to = totalDe(it) ?? totalDe(p.odds); if (!(to > 0)) { log(`sin línea: ${p.visitante} @ ${p.local}`); continue; }
        const c = !p.neutral && CONTRA[p.localId], a1 = norm(p.sede?.fullName), b1 = norm(c?.[0]), vi = c && (!a1 || a1.includes(b1) || b1.includes(a1)) ? contraDe(p.localId, p.inicio) : null;
        dato = formulaDe(to, w - n, vi?.valor); if (dato > R.corte) continue; p.sobra = Math.round((w - n) * 10) / 10; p.ciudad = `${a.city}, ${a.state}`;
        p.extra = { viento: vi ? Math.round(vi.valor * 10) / 10 : null, casas: casasDe(it) };
      } else if (clave === 'raro') { const n = normalDe(g.latitude, g.longitude, p.inicio); if (n == null) continue; dato = gfsVispera(g.latitude, g.longitude, p.inicio); if (dato == null || dato - n > R.corte) continue; p.sobra = Math.round((dato - n) * 10) / 10; p.ciudad = `${a.city}, ${a.state}`; }
      else { dato = mediaTemp(await prevision(f, g.latitude, g.longitude), p.inicio); if (dato == null || dato > R.max) continue; p.ciudad = `${a.city}, ${a.state}`; }
    } else {
      if (p.tipo !== 1) continue; const n = norm(p.sede?.fullName), g = Object.values(PARQUES).find((x) => n && (n.startsWith(norm(x[0])) || norm(x[0]).startsWith(n))); if (!g) continue; C.conSitio++;
      const w = vientoEn(await prevision(f, g[1], g[2]), p.inicio, g[3]); if (w == null || w > -R.min) continue; dato = -w; p.ciudad = g[0];
    }
    C.cumplen++; let to; if (R.mas) { const it = (await js(f, `${CORE}/${R.liga}/events/${p.id}/competitions/${p.id}/odds`).catch(() => ({}))).items; to = aperturaDe(it) ?? totalDe(it); } else to = await linea(f, R.liga, p);
    if (!(to > 0)) {   // en febrero y marzo de 2026 ESPN no dio ninguna línea universitaria: el tiempo basta para decidir, así que a 14 h o menos se avisa con «la línea que veas»
      if (!SIN_LINEA.has(clave) || Date.parse(p.inicio) - ahora > 14 * 3600e3) { log(`sin línea: ${p.visitante} @ ${p.local}`); continue; }
      to = null; C.sinLinea = (C.sinLinea || 0) + 1;
    } else C.conLinea++;
    out.push({ clave, id: p.id, inicio: p.inicio, local: p.local, visitante: p.visitante, ciudad: p.ciudad, total: to, sobra: p.sobra, ...(p.normal != null ? { normal: p.normal, grados: p.grados } : {}), dato: Math.round(dato * 10) / 10, ...(p.extra ? { extra: p.extra } : {}) });
  }
  log(`${clave}: ${JSON.stringify(C)}`); return out;
}
/** Líneas y cuotas tal como estaban al avisar: quedan en el libro para la revisión. */
const casasDe = (it) => (it || []).slice(0, 4).map((o) => [o.provider?.name, o.overUnder, o.underOdds, o.open?.total?.american, o.open?.under?.american]);
/** Línea a ,5: con total entero, hacia abajo si se va al Menos y hacia ARRIBA si se va al Más (9 → 9,5): nunca mejor que la del mercado. */
export const normal = (total, mas) => (mas ? Math.ceil(total - 0.5) : Math.floor(total - 0.5)) + 0.5;
export function preparar(p) { const base = p.total > 0 ? normal(p.total, REGLAS[p.clave].mas) : null, pel = REGLAS[p.clave].escalera.map((e) => ({ ...e, linea: base == null ? null : base + e.puntos })); return { p, base, pel, elegida: pel[0] }; }
/** El viento del vuelo en palabras: hacia dónde sopla y cuánto es lo normal allí. */
const porQueViento = (p) => { const k = (v) => Math.round(Math.abs(v) * 1.609), l = (v) => (k(v) < 2 ? 'casi nada' : `${k(v)} km/h ${v > 0 ? 'hacia fuera' : 'en contra'}`); if (['contra', 'suma', 'propio'].includes(p.clave)) return p.dato < -1 ? `soplará en contra del bateador a unos ${k(p.dato)} km/h (lo normal ahí es ${l(p.normal)})` : `apenas empujará la bola, cuando lo normal ahí es ${l(p.normal)}`; return `empujará la bola hacia fuera a unos ${k(p.dato)} km/h (lo normal ahí es ${l(p.normal)})`; };
const puesta = (R, e) => (e.linea == null ? (e.puntos ? `la línea normal + ${coma(e.puntos)}` : 'la línea normal') : coma(e.linea));
export function texto(a, importe, num = null, ahora = Date.now()) {
  const { p, pel } = a, R = REGLAS[p.clave], m = pel[0], c = cuando(p.inicio, ahora);
  return `🚨${R.ico}🚨 <b>APUESTA CON DINERO · ${R.titulo}</b> 🚨${R.ico}🚨\n━━━━━━━━━━━━━━━━\n📅 <b>${c.fecha} · ${c.hora}</b> (hora España)\n⏳ <b>${c.falta}</b> · PREPARTIDO, <u>no es en directo</u>\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n⚾ <b>${esc(p.visitante)} @ ${esc(p.local)}</b>\n${R.nombre} · ${esc(p.ciudad)}\n\n` +
    `🎯 <b>${R.mas ? 'MÁS' : 'MENOS'} de ${puesta(R, m)} carreras</b> · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(R.est)})` : ''}\n✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    (m.linea == null ? `ℹ️ No tengo la línea de este partido. Mira cuál es la normal (la que paga cerca de 1,85-1,90) y súmale ${coma(m.puntos)}. Ejemplo: si es 12,5, apuesta Menos de ${coma(12.5 + m.puntos)}.\n\n` : '') +
    dondeOtro(`${R.ruta} → partido → Total de carreras (alternativos)`, m.cuotaMin, ['calor', 'vuelo'].includes(p.clave), R.liga === 'mlb' ? 'no siempre tiene todos los de pretemporada' : 'no tiene todos los universitarios', R.liga === 'mlb' ? comparar(R.mas, R.mas ? 'Betfair' : 'Bet365') : betfairCara) +
    `${R.mas ? 'Si te dan una línea más baja con esa cuota, mejor. Más alta, no.' : 'Si te dan una línea más alta con esa cuota, mejor. Más baja, no.'}\n\n` +
    `<b>¿No está o no llega?</b> Prueba, en este orden:\n${pel.slice(1).map((e, i) => `${i + 2}ª <b>${R.mas ? 'Más' : 'Menos'} de ${puesta(R, e)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n${R.liga === 'college-baseball' && Date.parse(p.inicio) - ahora > 12 * 3600e3 ? '⏰ Cuanto antes, mejor: la línea suele bajar. Si Bet365 aún no tiene el partido, míralo otra vez por la mañana.\n' : ''}\n` +
    (p.clave === 'primavera' ? `🌵 Por qué: sumando la línea (${coma(p.total)}; lo normal en pretemporada es ${coma(PRIMAVERA.centro, 1)}), la temperatura (${p.grados} °C) y el viento de ese campo (${porQueViento({ ...p, clave: 'suma' })}), se esperan menos carreras de las que dice la casa.` : p.clave === 'formula' ? `📐 Por qué: la casa ha puesto la línea en ${coma(p.total)} carreras y, con el tiempo que se espera, ahí se suelen anotar menos. Las líneas tan altas se quedan cortas casi siempre porque unas pocas palizas inflan la media.` : p.clave === 'suma' ? `🌬️ Por qué: en ese campo el viento ${porQueViento(p)}${p.sobra <= -1 ? ` y se esperan ${p.grados} °C, ${coma(Math.round(-p.sobra))} menos de lo normal` : ''}. La bola se frena, salen menos jonrones y la casa no baja bastante la línea.` : p.clave === 'contra' ? `🌬️ Por qué: en ese campo el viento ${porQueViento(p)}. La bola se frena, salen menos jonrones y la casa no baja bastante la línea.` : p.clave === 'vuelo' ? `💨 Por qué: en ese campo el viento ${porQueViento(p)}${p.sobra >= 3 ? ` y se esperan ${p.grados} °C, ${coma(Math.round(p.sobra))} más de lo normal` : ''}. La bola vuela más y la casa sale con la línea corta.\n⏰ Cuanto antes la eches, mejor: la línea suele subir.` : p.clave === 'calor' ? `☀️ Por qué: se esperan ${Math.round((p.dato - 32) * 5 / 9)} °C, unos ${Math.round(p.sobra)} más de lo normal en ese campo. Con calor la bola vuela más y la casa sale con la línea corta.\n⏰ Cuanto antes la eches, mejor: la línea suele subir.` : p.clave === 'raro' ? `🧊 Por qué: se esperan ${coma(Math.round(p.dato))} °C, unos ${coma(Math.round(-p.sobra))} menos de lo normal en ese campo y estas fechas. Con frío la bola vuela menos y la casa no baja bastante la línea.` : p.clave === 'frio' ? `🥶 Por qué: se esperan ${coma(Math.round(p.dato))} °C. Con frío la bola vuela menos y la casa no baja bastante la línea.` : `🌬️ Por qué: el viento sopla en contra del bateador (unos ${coma(Math.round(p.dato * 1.609))} km/h) y frena la bola. En primavera la casa no lo cuenta.`);
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a, R = REGLAS[p.clave];
  return { id: `beis-${p.id}-${p.clave}`, tipo: 'beisbol', especialista: R.est, enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.visitante} @ ${p.local}`, seleccion: `${R.mas ? 'Más' : 'Menos'} de ${puesta(R, m)} carreras (${p.clave})`, cuota: m.cuotaMin, importe, estado: 'pendiente',
    resolver: { ...(m.linea == null ? { puntos: pel.map((e) => e.puntos) } : {}), evento: p.id, liga: R.liga, ...(R.mas ? { lado: 'OVER' } : {}), linea: m.linea, otras: pel.slice(1).map((e) => e.linea), dato: p.dato, total: p.total, ...(p.extra ? { sobra: p.sobra, ...p.extra } : {}) } };
}
/** Apunta la línea publicada después en un aviso que salió sin ella. */
export function conLinea(r, total) { const q = r.resolver, b = normal(total, q.lado === 'OVER'), L = (q.puntos || [0]).map((x) => b + x); q.linea = L[0]; q.otras = L.slice(1); q.total = total; r.seleccion = r.seleccion.replace(/la línea normal( \+ [\d,]+)?/, coma(L[0])); return r; }
/** En primavera un partido cortado antes de 9 entradas se devuelve; en el universitario la paliza (7 entradas) cuenta. */
export const nulo = (j, R) => R.liga === 'mlb' && Number(j?.header?.competitions?.[0]?.status?.period || 9) < 9;
export async function avisar(libro, { ahora = new Date(), f = globalThis.fetch, enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar, pausa = (e) => enPausa(e) } = {}) {
  const hechos = new Set(leer(libro, 4).map((r) => r.id)); let n = 0, papel = 0, n0 = 0;
  for (const clave of Object.keys(REGLAS)) {
    let xs = []; try { xs = await buscar(clave, +ahora, f, log); } catch (e) { log(`${clave}: ${e.message}`); }
    for (const p of xs) {
      if (!prueba && p.total > 0) { const v = leer(libro, 4).find((r) => r.id === `beis-${p.id}-${clave}` && r.estado === 'pendiente' && r.resolver?.linea == null); if (v) { conLinea(v, p.total); guardar(v); n0++; } }   // avisado sin línea y ya publicada: se apunta para poder liquidar
      const R = REGLAS[clave], a = preparar(p), q = pausa(R.est), importe = stakeValor(R.est, 0, a.elegida.cuotaMin), r = ficha(a, q ? 0 : importe, ahora); if (hechos.has(r.id)) continue; if (clave === 'propio' && p.extra?.apertura > p.total) { log(`campo propio: la línea ya ha bajado (${p.extra.apertura} → ${p.total}), se deja`); continue; } const gemelas = { calor: pausa(REGLAS.vuelo.est) ? [] : ['vuelo'], vuelo: ['calor'], raro: ['contra', 'suma'], contra: ['raro', 'suma'], suma: ['raro', 'contra'], formula: q ? [] : ['raro', 'contra', 'suma'] }[clave] || []; if (['raro', 'contra', 'suma'].includes(clave) && !pausa(REGLAS.formula.est)) gemelas.push('formula'); /* en papel, la fórmula ni estorba ni se calla */ if (gemelas.some((g) => hechos.has(`beis-${p.id}-${g}`))) continue; hechos.add(r.id);
      if (prueba) { log(texto(a, importe, 1, +ahora).replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
      if (q) { anotar(libro, [{ ...r, papel: true }]); papel++; continue; }
      const num = siguienteNumero(libro, ahora); if (!(await enviar(texto(a, importe, num, +ahora), { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
      anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
    }
  }
  if (!prueba && n + papel + n0) sinc(libro, 'Picks béisbol (tiempo)');
  log(`béisbol y tiempo: ${n} avisos, ${papel} en papel`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { const L = process.argv[2] || 'registro'; cargarSalud(L); avisar(L, { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
