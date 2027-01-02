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

// 26/12/2026 (scripts/comite/auditor, repetido aparte): con la previsión que de verdad había antes del partido (2023-26, cierre a 1,87),
// avisar la PRIMERA vez que llega a 10 mph no ganaba (−1,8 %, n 220). Si las previsiones de −2 y −1 días dan las dos 10+, +14,3 % (n 117, z 1,7);
// 30/12 (viento_reforecast): con previsiones reales de 2006-19, +2,1 % al cierre (n 747); +5 puntos a 1,48, acierto 69 %.
// si solo lo da una, −27 % (n 41) o −15 % (n 62). Se acaba con 10+ mph de verdad en el 74 % de los confirmados y en la mitad de los otros.
// Por eso se avisa a unas 24 h, con las DOS. Elegida después de ver los datos: hay que seguirla.
export const REGLA = { vientoMin: 10, cuotaMin: 1.87, horas: 28 };
// ESCALERA (25/12/2026, scripts/comite/pocos_fallos/): se apuesta la PRIMERA que pague su mínimo, de más segura a menos.
// 890 partidos 2009-26 a la cuota mínima: +5 puntos 71 % de aciertos y +5,6 % (z 2,49, positiva en las 3 épocas, peor bache 15 importes);
// +3 puntos 65 % y +4,1 %; línea normal 56 % y +4,6 % (bache 26). Mismo dinero, muchos menos fallos. `acierto` = el más bajo de los dos estudios.
// Precio real en Smarkets (dic 2026): mediana 1,48 con +5 (n 20) y 1,60 con +3 (n 31).
export const ESCALERA = [{ puntos: 5, cuotaMin: 1.48, acierto: 70 }, { puntos: 3, cuotaMin: 1.60, acierto: 64 }, { puntos: 0, cuotaMin: 1.87, acierto: 55 }];
/** Peldaño que se recomienda: el primero cuyo precio real en Smarkets llega al mínimo (o del que no hay precio). */
export function elegir(p) {
  return ESCALERA.find((e) => { const x = (p.smarkets || []).find((y) => y.linea === p.total + e.puntos); return !x || x.cuota >= e.cuotaMin; }) || ESCALERA[ESCALERA.length - 1];
}
// Estadios al aire libre (abreviatura de ESPN del equipo local → lat, lon). Cubiertos y de techo móvil: fuera.
export const ESTADIOS = {
  BUF: [42.774, -78.787], MIA: [25.958, -80.239], NE: [42.091, -71.264], NYJ: [40.814, -74.074], NYG: [40.814, -74.074],
  BAL: [39.278, -76.623], CIN: [39.095, -84.516], CLE: [41.506, -81.700], PIT: [40.447, -80.016], JAX: [30.324, -81.637],
  TEN: [36.166, -86.771], DEN: [39.744, -105.020], KC: [39.049, -94.484], PHI: [39.901, -75.168], WSH: [38.908, -76.864],
  CHI: [41.862, -87.617], GB: [44.501, -88.062], CAR: [35.226, -80.853], TB: [27.976, -82.503], SF: [37.403, -121.970], SEA: [47.595, -122.332],
};
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
async function json(fetchFn, u) { const r = await fetchFn(u, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); }
/** Primer total previo válido de la lista de casas (nunca el del directo); null si no hay. */
export const totalPrevio = (odds) => Number((odds || []).find((o) => o && !/live/i.test(o.provider?.name || '') && Number(o.overUnder) > 20)?.overUnder) || null;
/** Partidos de la NFL que empiezan en las próximas `horas`, en estadio al aire libre y con total publicado. */
export function candidatos(evs, ahora = Date.now(), horas = REGLA.horas, sinLinea = false) {
  const out = [];
  for (const ev of evs) {
    const c = ev.competitions?.[0]; if (!c) continue;
    const t = Date.parse(ev.date); if (!(t > ahora && t - ahora < horas * 3600e3)) continue;
    const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away');
    const est = ESTADIOS[h?.team?.abbreviation]; if (!est || c.venue?.indoor === true || c.neutralSite) continue;
    const total = totalPrevio(c.odds); if (!total && !sinLinea) continue;
    out.push({ id: String(ev.id), inicio: new Date(t).toISOString(), local: h.team.displayName, visitante: a.team.displayName, abr: h.team.abbreviation, total, lat: est[0], lon: est[1] });
  }
  return out;
}
/** Viento previsto (mph, 10 m) a la hora del saque con 2 días y con 1 día de antelación: { d2, d1 } (misma fuente que el estudio). */
export async function vientoPrevisto(lat, lon, iso, fetchFn = globalThis.fetch) {
  const d = await json(fetchFn, `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=wind_speed_10m_previous_day1,wind_speed_10m_previous_day2&wind_speed_unit=mph&timezone=UTC&forecast_days=4`);
  const i = d.hourly?.time?.indexOf(iso.slice(0, 13) + ':00') ?? -1, v = (k) => { const x = i >= 0 ? d.hourly[`wind_speed_10m_previous_day${k}`]?.[i] : null; return x == null ? null : Number(x); };
  return { d2: v(2), d1: v(1) };
}
/** Viento confirmado: las dos previsiones llegan al mínimo. */
export const confirmado = (v, min = REGLA.vientoMin) => v?.d2 != null && v?.d1 != null && v.d2 >= min && v.d1 >= min;
/** Precio del «Menos» en Smarkets (exchange con API pública, sin clave) para la línea del aviso y las más altas (+0,5/+1).
 *  Devuelve [{linea, cuota, neta}] ordenado por línea; vacío si no hay partido u oferta. Nunca lanza. */
export async function smarketsMenos(p, fetchFn = globalThis.fetch, ahora = Date.now()) {
  try {
    const H = { headers: { 'user-agent': 'Mozilla/5.0 (research-client)', accept: 'application/json' }, signal: AbortSignal.timeout(15000) };
    const g = async (u) => { const r = await fetchFn(SM + u, H); if (!r.ok) throw new Error(`Smarkets ${r.status}`); return r.json(); };
    const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z', t0 = Date.parse(p.inicio);
    const evs = (await g(`/events/?type=american_football_match&state=upcoming&start_datetime_min=${iso(t0 - 3 * 3600e3)}&start_datetime_max=${iso(t0 + 3 * 3600e3)}&limit=50`)).events || [];
    let ev = null, pm = 0;
    for (const e of evs) { const [a, b] = String(e.name || '').split(/\s+at\s+/i); if (!b) continue; const x = Math.min(parecido(p.visitante, a), parecido(p.local, b)); if (x > pm) { pm = x; ev = e; } }
    if (!ev || pm < 0.5) return [];
    const lineas = [p.total, p.total + 0.5, p.total + 1, p.total + 3, p.total + 5];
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
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ',');
export function textoPick(p, num = null, ahora = Date.now()) {
  const c = cuando(p.inicio, ahora), m = elegir(p), i = ESCALERA.indexOf(m), resto = ESCALERA.slice(i + 1);
  const peldano = (e) => `<b>Menos de ${coma(p.total + e.puntos)}</b> a cuota ≥ <b>${coma(e.cuotaMin, 2)}</b> en Bet365 (Betfair ≥ ${minBetfair(e.cuotaMin)}) · acierta ${e.acierto} de cada 100`;
  return `🚨🌬️🚨 <b>APUESTA CON DINERO · VIENTO NFL</b> 🚨🌬️🚨\n` +
    `━━━━━━━━━━━━━━━━\n` +
    `📅 <b>${c.fecha} · ${c.hora}</b> (hora España)\n` +
    `⏳ <b>${c.falta}</b> · PREPARTIDO, <u>no es en directo</u>\n` +
    (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n` +
    `🏈 <b>${p.visitante} @ ${p.local}</b>\n` +
    `🎯 <b>MENOS de ${coma(p.total + m.puntos)} puntos</b> · importe <b>${eur(p.importe)}</b>${horquilla() ? ` (confianza ${confianza('NFL_VIENTO')})` : ''}\n` +
    `🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n` +
    `💨 Viento previsto en el saque: <b>${Math.round(p.viento)} mph</b> (estadio al aire libre)\n` +
    (p.vientoAntes ? `✔️ <b>Confirmado</b>: la previsión del día anterior ya daba ${Math.round(p.vientoAntes)} mph\n` : '') + '\n' +
    `<b>DÓNDE APOSTAR</b> (la que pague más de las dos)\n🟢 <b>LO NORMAL ES QUE ESTÉ</b> en las dos casas.\n` +
    `🟡 <b>Betfair Exchange</b> → Fútbol americano → partido → Total de puntos → <b>Menos de ${coma(p.total + m.puntos)}</b> a cuota ≥ <b>${minBetfair(m.cuotaMin)}</b> (ya cuenta su comisión del 5 %).\n` +
    `🏠 <b>Bet365</b> → Fútbol americano → partido → ${m.puntos ? 'Totales alternativos' : 'Total de puntos'} → <b>Menos de ${coma(p.total + m.puntos)}</b> a cuota ≥ <b>${coma(m.cuotaMin, 2)}</b>.\n` +
    lineaSmarkets(p.smarkets) + '\n' +
    (resto.length ? `<b>¿No llega al mínimo?</b> Prueba, en este orden:\n${resto.map((e, k) => `${k + 2}ª ${peldano(e)}`).join('\n')}\n` : '') +
    `👉 <b>Elige solo una, no las sumes.</b> Si ninguna llega a su mínimo, déjala pasar.\n\n` +
    `✅ Apuesta YA: la línea suele bajar con el viento antes del partido.\n` +
    `🔎 En 890 partidos con viento desde 2009 la ganancia fue de unos 4 € por cada 100 €, con cualquiera de las tres a su cuota mínima.`;
}
export async function picks(fetchFn = globalThis.fetch, ahora = Date.now(), esperas = [20, 60]) {
  const evs = []; for (const d of [ahora, ahora + 86400e3, ahora + 2 * 86400e3]) { try { evs.push(...((await json(fetchFn, `${ESPN}?dates=${ymd(d)}`)).events || [])); } catch (e) { console.log(`ESPN NFL: ${e.message}`); } }
  const vistos = new Set(), out = [];
  for (const c of candidatos(evs, ahora, REGLA.horas, true)) {
    if (vistos.has(c.id)) continue; vistos.add(c.id);
    let v = null; for (const s of [0, ...esperas]) { if (s) await new Promise((r) => setTimeout(r, s * 1000)); try { v = await vientoPrevisto(c.lat, c.lon, c.inicio, fetchFn); break; } catch (e) { console.log(`viento ${c.abr}: ${e.message}`); } }
    if (v?.d1 == null || v?.d2 == null) out.sinDato = (out.sinDato || 0) + 1;   // el 20/12/2026 la previsión rechazó 7 partidos y salió «0 picks» como si nada
    console.log(`· ${c.visitante} @ ${c.local}: total ${c.total ?? 'sin publicar'} · viento previsto hace un día ${v?.d2 ?? '?'} mph, ahora ${v?.d1 ?? '?'} mph${confirmado(v) ? ' → CONFIRMADO' : ''}`);
    if (confirmado(v) && !c.total) {   // con viento y sin línea en el marcador: se busca en la ficha de cuotas antes de darlo por perdido
      try { c.total = totalPrevio((await json(fetchFn, `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${c.id}/competitions/${c.id}/odds`)).items); } catch (e) { console.log(`cuotas ${c.abr}: ${e.message}`); }
      console.log(c.total ? `  línea de repuesto: ${c.total}` : '  viento confirmado pero sin línea publicada: se vuelve a mirar en la próxima pasada'); if (!c.total) continue;
    }
    if (confirmado(v)) out.push({ ...c, viento: v.d1, vientoAntes: v.d2, cuotaMin: REGLA.cuotaMin, importe: stakeValor('NFL_VIENTO', 0, 1.91) });
  }
  return out;
}
export const deNfl = (p, ahora = new Date()) => { const m = elegir(p), linea = p.total + m.puntos;
  return { id: `nfl-${p.id}-menos`, tipo: 'nfl', enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.visitante} @ ${p.local}`,
    seleccion: `Menos de ${coma(linea)} puntos (viento ${Math.round(p.viento)} mph)`, cuota: m.cuotaMin, importe: p.importe, estado: 'pendiente',
    resolver: { evento: p.id, linea, lado: 'UNDER', otras: ESCALERA.filter((e) => e !== m).map((e) => p.total + e.puntos) } }; };

export async function main({ ps = null, enviar = E.enviarTelegram, id = () => E.ultimoId } = {}) {
  if (process.env.REGISTRO) (await import('./vigilante.mjs')).cargarSalud(process.env.REGISTRO);
  ps ||= await picks();
  console.log(`NFL viento: ${ps.length} picks`);
  const REG = process.env.REGISTRO;
  const R = REG ? await import('./registro.mjs') : null;
  for (const p of ps) {
    const pausa = enPausa('NFL_VIENTO');
    p.smarkets = await smarketsMenos(p);
    const num = R && !pausa ? R.siguienteNumero(REG) : null, rec = pausa ? { ...deNfl(p), papel: true, importe: 0 } : { ...deNfl(p), ...(num ? { num } : {}) };
    if (R && R.leer(REG, 10).some((r) => r.id === rec.id)) { console.log(`ya enviado: ${p.visitante} @ ${p.local}`); continue; }
    const t = (pausa ? '⏸️ <b>EN PAUSA: solo en papel, NO apuestes</b> (el vigilante ha visto que este método pierde con los resultados reales).\n' : '') + textoPick(p, num); console.log(t.replace(/<[^>]+>/g, ''));
    const ok = process.env.SIN_TELEGRAM === '1' || await enviar(t);
    if (!ok) { console.log(`Telegram no respondió: ${rec.id}; se repite en la próxima pasada`); process.exitCode = 1; continue; }   // primero se envía y luego se apunta: así nunca se da por hecho un aviso que no llegó
    if (R) { R.anotar(REG, [rec]); if (process.env.SIN_TELEGRAM !== '1') R.marcarMensaje(REG, rec.id, id()); }
  }
  // 2 o más picks de la misma jornada: mensaje aparte con las dobles (también reintenta las que no llegaron)
  let nd = 0; if (R && process.env.SIN_TELEGRAM !== '1') { try { nd = await avisarDobles(REG, enviar, id); } catch (e) { console.log(`dobles: ${e.message}`); } }
  if (R && (ps.length || nd)) R.sincronizar(REG, 'Picks NFL (viento)');
  if (ps.sinDato) { console.log(`sin previsión de viento en ${ps.sinDato} partidos: el reloj repite la pasada`); process.exitCode = 1; }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
