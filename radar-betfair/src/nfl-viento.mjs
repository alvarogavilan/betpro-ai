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
import { stakeValor, eur, enPausa } from './plan.mjs';

export const REGLA = { vientoMin: 10, cuotaMin: 1.87, horas: 30 };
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
export function textoPick(p, num = null) {
  return `🌬️💶 <b>APUESTA CON DINERO · MÉTODO VIENTO NFL</b>${num ? ` · <b>pick nº ${num} de hoy</b>` : ''}\n` +
    `🏈 <b>NFL · Menos de ${String(p.total).replace('.', ',')} puntos</b>\n${p.visitante} @ ${p.local} · ${new Date(p.inicio).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', hour: '2-digit', minute: '2-digit' })} (hora España)\n` +
    `Viento previsto en el saque: <b>${Math.round(p.viento)} mph</b> (estadio al aire libre).\n` +
    `Bet365 → Fútbol americano → partido → Total de puntos → <b>Menos de ${String(p.total).replace('.', ',')}</b> (o una línea más alta) a cuota ≥ <b>${p.cuotaMin.toFixed(2).replace('.', ',')}</b>. Importe <b>${eur(p.importe)}</b>.\n` +
    `🔎 Con el viento PREVISTO (como este aviso), 2022-25: +14,3 % a cuota 1,87 en 162 partidos. Si la línea ya ha bajado más de 3 puntos, déjalo.`;
}
export async function picks(fetchFn = globalThis.fetch, ahora = Date.now()) {
  const evs = []; for (const d of [ahora, ahora + 86400e3]) { try { evs.push(...((await json(fetchFn, `${ESPN}?dates=${ymd(d)}`)).events || [])); } catch (e) { console.log(`ESPN NFL: ${e.message}`); } }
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
    const num = R && !pausa ? R.siguienteNumero(REG) : null, rec = pausa ? { ...deNfl(p), papel: true, importe: 0 } : { ...deNfl(p), ...(num ? { num } : {}) };
    if (R && R.anotar(REG, [rec]) === 0) { console.log(`ya enviado: ${p.visitante} @ ${p.local}`); continue; }
    const t = (pausa ? '⏸️ <b>EN PAUSA: solo en papel, NO apuestes</b> (el vigilante ha visto que este método pierde con los resultados reales).\n' : '') + textoPick(p, num); console.log(t.replace(/<[^>]+>/g, ''));
    if (process.env.SIN_TELEGRAM !== '1' && await E.enviarTelegram(t) && R) R.marcarMensaje(REG, rec.id, E.ultimoId);
  }
  if (R && ps.length) R.sincronizar(REG, 'Picks NFL (viento)');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
