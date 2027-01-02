#!/usr/bin/env node
// Reloj propio: pone en marcha cada tarea a su hora SIN depender de Claude ni del cron de GitHub (que se retrasa horas o se salta).
// Lo ejecutan el vigilante del fútbol cada 10 minutos y, de reserva, .github/workflows/reloj.yml. Cada vuelta mira las tareas que tocan
// y las que no han corrido desde su hora las lanza. Todo gratis: el repositorio es público. Uso: GH_TOKEN=… node src/reloj.mjs [--ver]
import { fileURLToPath } from 'node:url';

/** `horas`: hora de España. `siempre`: tiene que haber una en marcha (o en cola). `cada`: horas entre una y otra. */
export const TAREAS = [
  { w: 'resumen-del-dia', horas: ['08:25'] },
  { w: 'picks-gratis', horas: ['12:07', '18:07'] },                       // aquí va el viento de la NFL
  { w: 'avisos-nba', horas: ['00:41'], inputs: { modo: 'cierre' } },      // foto de cierre de la NBA (papel, sin Telegram)
  { w: 'biblioteca-viva', horas: ['06:17', '14:47', '21:27'] },
  { w: 'app-web', horas: ['07:40'] },
  { w: 'poly-ganadores', horas: ['11:50'], inputs: { modo: 'diario' } },
  { w: 'jugadores-proximos', horas: ['11:55'] },
  { w: 'comite-mensual', horas: ['10:17'], dia: 1 },
  { w: 'beisbol-tiempo', cada: 2, utc: [6, 23], meses: [2, 10] },         // calor en la MLB
  { w: 'ncaaf-gran-favorito', cada: 2, utc: [6, 23], meses: [8, 12] },   // más puntos con gran favorito y total corto
  { w: 'ncaab-arbitros-papel', siempre: true, utc: [16, 5], meses: [11, 4], inputs: { modo: 'registro' } },   // árbitros, pista y descanso
  { w: 'tarjeta-forzada', horas: ['11:20', '17:05', '22:50'] },            // tarjeta de jugador en directo (papel, sin Telegram)
  { w: 'beisbol-invierno-papel', cada: 2, utc: [14, 4], meses: [10, 1] },  // ligas de invierno de béisbol (papel, sin Telegram)
  { w: 'nba-cuotas-papel', siempre: true, utc: [16, 5], meses: [10, 6], inputs: { minutos: '330' } },   // bajas y cuotas del baloncesto antes del partido (papel, sin Telegram)
  { w: 'primera-mitad-vivo', siempre: true, inputs: { minutos: '330' } },   // goles de la 1.ª parte en directo con remates y precio (papel, sin Telegram)
  { w: 'directo-futbol', siempre: true, inputs: { duracion: '350' } },    // también liquida los resultados
];
const MALAS = new Set(['failure', 'timed_out', 'startup_failure']);
const ESPERA = 6 * 3600e3;      // una hora perdida se recupera hasta 6 h después; más tarde ya no
const entre = (x, [a, b]) => (a <= b ? x >= a && x < b : x >= a || x < b), entreMeses = (x, [a, b]) => (a <= b ? x >= a && x <= b : x >= a || x <= b);
/** Hora de España (ese día, 'HH:MM') → instante. */
export function instante(ahora, hhmm) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ahora)).map((x) => [x.type, Number(x.value)]));
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute), desfase = local - Math.floor(ahora / 60e3) * 60e3, [h, m] = hhmm.split(':').map(Number);
  return { t: Date.UTC(p.year, p.month - 1, p.day, h, m) - desfase, dia: p.day };
}
/** ¿Hay que lanzarla? runs = últimas ejecuciones [{status, created_at}]. Devuelve el motivo o null. */
export function toca(T, runs, ahora) {
  const d = new Date(ahora); if (T.utc && !entre(d.getUTCHours(), T.utc)) return null; if (T.meses && !entreMeses(d.getUTCMonth() + 1, T.meses)) return null;
  const activa = runs.some((r) => r.status !== 'completed'), ultima = Math.max(0, ...runs.map((r) => Date.parse(r.created_at)));
  if (activa) return null;
  if (T.siempre) return ahora - ultima > 5 * 60e3 ? 'no hay ninguna en marcha' : null;     // 5 min de respiro: si falla al arrancar, no entra en bucle
  if (T.cada) return ahora - ultima >= T.cada * 3600e3 ? `más de ${T.cada} h sin correr` : null;
  for (const h of T.horas) {
    const x = instante(ahora, h); if ((T.dia && x.dia !== T.dia) || ahora < x.t || ahora - x.t >= ESPERA) continue;
    if (ultima < x.t) return `la de las ${h}`;
    const hechas = runs.filter((r) => Date.parse(r.created_at) >= x.t), malas = hechas.filter((r) => MALAS.has(r.conclusion));   // una que acabó mal no cuenta: se repite dos veces como mucho
    if (malas.length && malas.length === hechas.length && malas.length < 3 && ahora - ultima > 15 * 60e3) return `repetir la de las ${h}: acabó mal`;
  }
  return null;
}
export async function vuelta({ repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN, ahora = Date.now(), f = globalThis.fetch, ver = false, log = console.log } = {}) {
  const H = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'research-client' }, base = `https://api.github.com/repos/${repo}/actions/workflows`; let n = 0;
  for (const T of TAREAS) {
    try {
      const r = await f(`${base}/${T.w}.yml/runs?per_page=10`, { headers: H, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${r.status} al mirar`);
      const motivo = toca(T, (await r.json()).workflow_runs || [], ahora); if (!motivo) continue;
      log(`${ver ? 'tocaría' : 'lanzo'} ${T.w}: ${motivo}`); n++; if (ver) continue;
      const x = await f(`${base}/${T.w}.yml/dispatches`, { method: 'POST', headers: H, body: JSON.stringify({ ref: 'main', ...(T.inputs ? { inputs: T.inputs } : {}) }), signal: AbortSignal.timeout(20000) });
      if (!x.ok) throw new Error(`${x.status} al lanzar`);
    } catch (e) { log(`reloj, ${T.w}: ${e.message}`); }
  }
  return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) vuelta({ ver: process.argv.includes('--ver') }).then((n) => console.log(`reloj: ${n} tareas`));
