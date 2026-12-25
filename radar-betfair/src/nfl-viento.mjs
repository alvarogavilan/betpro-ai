// NFL: «Menos» del total cuando el viento previsto en un estadio al aire libre es de 10 mph o más.
// Comité NFL 7/12/2026 (scripts/comite/nfl): regla elegida con 2006-2020 y examinada a ciegas en 2021-2025 contra el total
// de CIERRE: +13,6 % en 284 partidos (z 2,43); todos los umbrales de 8 a 18 mph salen positivos a ciegas y gana más cuanto
// más viento. Ojo: la historia usa el viento medido en el partido; aquí se usa la PREVISIÓN (Open-Meteo, gratis, sin clave)
// para la hora del saque. 8/12: probado con previsiones ARCHIVADAS de 2022-25 (lo que de verdad se usa): +14,3 % a 1,87 en
// 162 partidos (z 2,3; 3 de 4 temporadas en verde); con 15+ mph previstos no gana más (n 31), así que se quita el ×1,5
// y el importe sube a 1× la base (ventaja encogida ~7 %, mayor que la del directo). Antes: importe ×1,5 con 15+ mph: el efecto crece con el viento en entreno (+4,6 % con 10, +11,2 % con 15)
// y se confirmó a ciegas (+13,6 % con 10, +17,5 % con 15), que tiene error: por eso el calendario usa una ventaja muy encogida, no el +13,6 %.
// Fuentes: calendario y total de ESPN (gratis), previsión de Open-Meteo. Uso: node src/nfl-viento.mjs
import { fileURLToPath } from 'node:url';
import * as E from './envio.mjs';
import { SM, COMISION_SMARKETS, cuotaDe } from './smarkets.mjs';
import { parecido } from './liquidador.mjs';
import { stakeValor, eur, enPausa, horquilla, confianza } from './plan.mjs';
import { avisarDobles } from './dobles-viento.mjs';

export const REGLA = { vientoMin: 10, cuotaMin: 1.87, horas: 50 };   // 23/12: de 30 a 50 h; la previsión de −2 días rinde igual que la de −1 (+4,7 % n 175 frente a +4,4 % n 154) y la línea aún no ha bajado
// Opción segura (23/12/2026, 1.328 partidos 2006-26 con viento ≥10): «Menos» con 3 puntos más acierta el 64,4 % (55,3 % la normal) y deja
// el 58 % de los días en verde (49 %), con algo menos de ganancia. Umbral de rentabilidad 1,55; se pide 1,60. Más puntos (+7, +10) ya no ganan.
export const SEGURA = { puntos: 3, cuotaMin: 1.60 };
// Más seguras todavía (25/12/2026, scripts/comite/pocos_fallos/lineas_viento.py): aciertan más, pero la casa suele pagar justo el mínimo o menos.
export const MAS_SEGURAS = [{ puntos: 5, cuotaMin: 1.48, de10: 7 }, { puntos: 10, cuotaMin: 1.28, de10: 8 }];
// Estadios al aire libre (abreviatura de ESPN del equipo local → lat, lon). Cubiertos y de techo móvil: fuera.
export const ESTADIOS = {
  BUF: [42.774, -78.787], MIA: [25.958, -80.239], NE: [42.091, -71.264], NYJ: [40.814, -74.074], NYG: [40.814, -74.074],
  BAL: [39.278, -76.623], CIN: [39.095, -84.516], CLE: [41.506, -81.700], PIT: [40.447, -80.016], JAX: [30.324, -81.637],
  TEN: [36.166, -86.771], DEN: [39.744, -105.020], KC: [39.049, -94.484], PHI: [39.901, -75.168], WSH: [38.908, -76.864],
  CHI: [41.862, -87.617], GB: [44.501, -88.062], CAR: [35.226, -80.853], TB: [27.976, -82.503], SF: [37.403, -121.970], SEA: [47.595, -122.332],
};
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
async function json(fetchFn, u) { const r = await fetchFn(u, { headers: { accept: 'application/json', 'user-agent': 'betpro-avisos/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); }
/** Partidos de la NFL que empiezan en las próximas `horas`, en estadio al aire libre y con total publicado. */
export function candidatos(evs, ahora = Date.now(), horas = REGLA.horas) {
  const out = [];
  for (const ev of evs) {
    const c = ev.competitions?.[0]; if (!c) continue;
    const t = Date.parse(ev.date); if (!(t > ahora && t - ahora < horas * 3600e3)) continue;
    const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away');
    const est = ESTADIOS[h?.team?.abbreviation]; if (!est || c.venue?.indoor === true || c.neutralSite) continue;
    const total = Number((c.odds || [])[0]?.overUnder); if (!(total > 20)) continue;
    out.push({ id: String(ev.id), inicio: new Date(t).toISOString(), local: h.team.displayName, visitante: a.team.displayName, abr: h.team.abbreviation, total, lat: est[0], lon: est[1] });
  }
  return out;
}
/** Viento previsto (mph, 10 m) a la hora del saque. */
export async function vientoPrevisto(lat, lon, iso, fetchFn = globalThis.fetch) {
  const d = await json(fetchFn, `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=wind_speed_10m&wind_speed_unit=mph&timezone=UTC&forecast_days=4`);
  const hora = iso.slice(0, 13) + ':00', i = d.hourly?.time?.indexOf(hora);
  return i >= 0 ? Number(d.hourly.wind_speed_10m[i]) : null;
}
/** Precio del «Menos» en Smarkets (exchange con API pública, sin clave) para la línea del aviso y las más altas (+0,5/+1).
 *  Devuelve [{linea, cuota, neta}] ordenado por línea; vacío si no hay partido u oferta. Nunca lanza. */
export async function smarketsMenos(p, fetchFn = globalThis.fetch, ahora = Date.now()) {
  try {
    const H = { headers: { 'user-agent': 'Mozilla/5.0 (betpro-avisos)', accept: 'application/json' }, signal: AbortSignal.timeout(15000) };
    const g = async (u) => { const r = await fetchFn(SM + u, H); if (!r.ok) throw new Error(`Smarkets ${r.status}`); return r.json(); };
    const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z', t0 = Date.parse(p.inicio);
    const evs = (await g(`/events/?type=american_football_match&state=upcoming&start_datetime_min=${iso(t0 - 3 * 3600e3)}&start_datetime_max=${iso(t0 + 3 * 3600e3)}&limit=50`)).events || [];
    let ev = null, pm = 0;
    for (const e of evs) { const [a, b] = String(e.name || '').split(/\s+at\s+/i); if (!b) continue; const x = Math.min(parecido(p.visitante, a), parecido(p.local, b)); if (x > pm) { pm = x; ev = e; } }
    if (!ev || pm < 0.5) return [];
    const lineas = [p.total, p.total + 0.5, p.total + 1];
    const ms = ((await g(`/events/${ev.id}/markets/`)).markets || []).filter((m) => m.market_type?.name === 'OVER_UNDER' && lineas.includes(Number(m.market_type.param)));
    if (!ms.length) return [];
    const out = [];
    for (const m of ms) {
      const cs = (await g(`/markets/${m.id}/contracts/`)).contracts || [], Q = await g(`/markets/${m.id}/quotes/`);
      const u = cs.find((c) => /under/i.test(`${c.slug} ${c.name}`)); if (!u) continue;
      const of = ((Q[u.id] || {}).offers || []).slice().sort((a, b) => a.price - b.price)[0]; if (!of) continue;
      const cuota = cuotaDe(of.price); out.push({ linea: Number(m.market_type.param), cuota, neta: Math.round((1 + (cuota - 1) * (1 - COMISION_SMARKETS)) * 100) / 100 });
    }
    return out.sort((a, b) => a.linea - b.linea);
  } catch (e) { console.log(`Smarkets NFL: ${e.message}`); return []; }
}
/** Cuota mínima en Betfair (comisión 5 % sobre la ganancia) para igualar la cuota mínima de Bet365. */
export const minBetfair = (c) => (Math.ceil((1 + (c - 1) / 0.95) * 100) / 100).toFixed(2).replace('.', ',');
export function lineaSmarkets(sm) {
  if (!sm?.length) return '';
  return `🟣 <b>Smarkets ahora</b> (solo de referencia; comisión 2 % ya restada): ${sm.map((x) => `Menos de ${String(x.linea).replace('.', ',')} a <b>${x.neta.toFixed(2).replace('.', ',')}</b>`).join(' · ')}. Compáralo con lo que veas en Betfair.\n`;
}
/** Cuándo se juega, sin dudas: día de la semana, fecha y hora de España, y cuánto falta. */
export function cuando(inicio, ahora = Date.now()) {
  const tz = { timeZone: 'Europe/Madrid' }, dia = (t) => new Intl.DateTimeFormat('en-CA', { ...tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const fecha = new Intl.DateTimeFormat('es-ES', { ...tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(inicio)).toUpperCase();
  const hora = new Intl.DateTimeFormat('es-ES', { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(inicio));
  const dd = Math.round((Date.parse(dia(inicio)) - Date.parse(dia(ahora))) / 86400e3), h = Math.max(0, Math.round((Date.parse(inicio) - ahora) / 3600e3));
  const falta = dd <= 0 ? `HOY, dentro de ${h} h` : dd === 1 ? `MAÑANA (faltan ${h} h)` : dd === 2 ? `PASADO MAÑANA (faltan ${h} h)` : `dentro de ${dd} días`;
  return { fecha, hora, falta };
}
export function textoPick(p, num = null, ahora = Date.now()) {
  const c = cuando(p.inicio, ahora), linea = String(p.total).replace('.', ',');
  return `🚨🌬️🚨 <b>APUESTA CON DINERO · VIENTO NFL</b> 🚨🌬️🚨\n` +
    `━━━━━━━━━━━━━━━━\n` +
    `📅 <b>${c.fecha} · ${c.hora}</b> (hora España)\n` +
    `⏳ <b>${c.falta}</b> · PREPARTIDO, <u>no es en directo</u>\n` +
    (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n` +
    `🏈 <b>${p.visitante} @ ${p.local}</b>\n` +
    `🎯 <b>MENOS de ${linea} puntos</b> · importe <b>${eur(p.importe)}</b>${horquilla() ? ` (confianza ${confianza('NFL_VIENTO')})` : ''}\n` +
    `💨 Viento previsto en el saque: <b>${Math.round(p.viento)} mph</b> (estadio al aire libre)\n\n` +
    `<b>DÓNDE APOSTAR</b> (busca la línea igual o más alta):\n` +
    `🟡 <b>Betfair Exchange</b> → Fútbol americano → partido → Total de puntos → <b>Menos de ${linea}</b>: entra si ves <b>≥ ${minBetfair(p.cuotaMin)}</b> (tras su comisión del 5 % equivale a ${p.cuotaMin.toFixed(2).replace('.', ',')}). Suele pagar más que Bet365 → <b>primera opción</b>.\n` +
    `🟢 <b>Bet365</b> → Fútbol americano → partido → Total de puntos → <b>Menos de ${linea}</b> a cuota ≥ <b>${p.cuotaMin.toFixed(2).replace('.', ',')}</b>.\n` +
    lineaSmarkets(p.smarkets) + '\n' +
    `🛡️ <b>¿Prefieres acertar más?</b> En vez de la normal: <b>Menos de ${String(p.total + SEGURA.puntos).replace('.', ',')}</b> (Bet365 → Totales alternativos) a cuota ≥ <b>${SEGURA.cuotaMin.toFixed(2).replace('.', ',')}</b> (Betfair ≥ ${minBetfair(SEGURA.cuotaMin)}), mismo importe. Acierta unas 64 de cada 100, frente a 55 la normal, pero gana algo menos.\n` +
    MAS_SEGURAS.map((m) => `🛡️ Aún más segura: <b>Menos de ${String(p.total + m.puntos).replace('.', ',')}</b> a cuota ≥ <b>${m.cuotaMin.toFixed(2).replace('.', ',')}</b> (Betfair ≥ ${minBetfair(m.cuotaMin)}). Acierta ${m.de10} de cada 10.\n`).join('') +
    `Si pagan menos del mínimo, no compensa. <b>Elige solo una, no las sumes.</b>\n\n` +
    `✅ Apuesta YA: la línea suele bajar con el viento antes del partido.\n` +
    `⛔ Si la línea ya ha bajado más de 3 puntos, déjalo.\n` +
    `🔎 En 1.328 partidos con viento desde 2006 acertó el 55 %. Ganancia esperada: unos 4 € por cada 100 €.`;
}
export async function picks(fetchFn = globalThis.fetch, ahora = Date.now()) {
  const evs = []; for (const d of [ahora, ahora + 86400e3, ahora + 2 * 86400e3]) { try { evs.push(...((await json(fetchFn, `${ESPN}?dates=${ymd(d)}`)).events || [])); } catch (e) { console.log(`ESPN NFL: ${e.message}`); } }
  const vistos = new Set(), out = [];
  for (const c of candidatos(evs, ahora)) {
    if (vistos.has(c.id)) continue; vistos.add(c.id);
    let v = null; try { v = await vientoPrevisto(c.lat, c.lon, c.inicio, fetchFn); } catch (e) { console.log(`viento ${c.abr}: ${e.message}`); }
    console.log(`· ${c.visitante} @ ${c.local}: total ${c.total} · viento previsto ${v ?? '?'} mph`);
    if (v != null && v >= REGLA.vientoMin) out.push({ ...c, viento: v, cuotaMin: REGLA.cuotaMin, importe: stakeValor('NFL_VIENTO', 0, 1.91) });
  }
  return out;
}
export const deNfl = (p, ahora = new Date()) => ({ id: `nfl-${p.id}-menos`, tipo: 'nfl', enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.visitante} @ ${p.local}`,
  seleccion: `Menos de ${String(p.total).replace('.', ',')} puntos (viento ${Math.round(p.viento)} mph)`, cuota: p.cuotaMin, importe: p.importe, estado: 'pendiente',
  resolver: { evento: p.id, linea: p.total, lado: 'UNDER' } });

async function main() {
  if (process.env.REGISTRO) (await import('./vigilante.mjs')).cargarSalud(process.env.REGISTRO);
  const ps = await picks();
  console.log(`NFL viento: ${ps.length} picks`);
  const REG = process.env.REGISTRO;
  const R = REG ? await import('./registro.mjs') : null;
  for (const p of ps) {
    const pausa = enPausa('NFL_VIENTO');
    p.smarkets = await smarketsMenos(p);
    const num = R && !pausa ? R.siguienteNumero(REG) : null, rec = pausa ? { ...deNfl(p), papel: true, importe: 0 } : { ...deNfl(p), ...(num ? { num } : {}) };
    if (R && R.anotar(REG, [rec]) === 0) { console.log(`ya enviado: ${p.visitante} @ ${p.local}`); continue; }
    const t = (pausa ? '⏸️ <b>EN PAUSA: solo en papel, NO apuestes</b> (el vigilante ha visto que este método pierde con los resultados reales).\n' : '') + textoPick(p, num); console.log(t.replace(/<[^>]+>/g, ''));
    if (process.env.SIN_TELEGRAM !== '1' && await E.enviarTelegram(t) && R) R.marcarMensaje(REG, rec.id, E.ultimoId);
  }
  // 2 o más picks de la misma jornada: mensaje aparte con las dobles (también reintenta las que no llegaron)
  let nd = 0; if (R && process.env.SIN_TELEGRAM !== '1') { try { nd = await avisarDobles(REG, E.enviarTelegram, () => E.ultimoId); } catch (e) { console.log(`dobles: ${e.message}`); } }
  if (R && (ps.length || nd)) R.sincronizar(REG, 'Picks NFL (viento)');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
