#!/usr/bin/env node
// Biblioteca viva: cada día guarda gratis lo que pasó (y lo que se ofrecía antes de empezar) para que la biblioteca
// crezca sola. Fuentes sin clave: ESPN (fútbol de ~50 ligas con minuto de cada gol y cuotas, NBA, NHL, MLB, NFL, tenis
// ATP/WTA) y Polymarket (esports: precios de los partidos abiertos y resultados). Se escribe en JSON Lines por mes:
//   <dir>/<fuente>/<AAAA-MM>.jsonl   (una línea por partido; se sustituye si el mismo id vuelve con más datos)
// Uso: node src/recolector.mjs <dir> [días hacia atrás=2]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIGAS } from './espn.mjs';
import { tablaDirecto } from './ficha.mjs';
import { NUEVAS } from './historial-directo.mjs';
import { API as POLY, SERIES, partido } from './esports.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
async function json(fetchFn, url) {
  const r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}
const num = (x) => { const v = Number(x); return Number.isFinite(v) ? v : null; };
/** Cuotas que trae ESPN (casa de EE. UU.): línea, total, cuotas americanas → decimales. */
export function cuotas(o) {
  if (!o) return null;
  const dec = (ml) => { const v = num(ml); return v == null ? null : +(v > 0 ? 1 + v / 100 : 1 + 100 / -v).toFixed(3); };
  const r = { casa: o.provider?.name || null, linea: o.details || null, total: num(o.overUnder), spread: num(o.spread),
    local: dec(o.homeTeamOdds?.moneyLine ?? o.moneyline?.home?.close?.odds), visitante: dec(o.awayTeamOdds?.moneyLine ?? o.moneyline?.away?.close?.odds),
    empate: dec(o.drawOdds?.moneyLine ?? o.moneyline?.draw?.close?.odds) };
  // línea de APERTURA de la casa (ESPN la manda junto a la actual en moneyline/pointSpread/total → open): así cada partido
  // guarda apertura y cierre (la foto de la noche anterior/mañana es casi el cierre)
  const linea = (x) => (x == null || x === '' ? null : num(String(x).replace(/^[ou]/i, '')));
  const ab = { local: dec(o.moneyline?.home?.open?.odds), visitante: dec(o.moneyline?.away?.open?.odds), empate: dec(o.moneyline?.draw?.open?.odds),
    spread: linea(o.pointSpread?.home?.open?.line), total: linea(o.total?.over?.open?.line),
    cuota_spread: dec(o.pointSpread?.home?.open?.odds), cuota_mas: dec(o.total?.over?.open?.odds) };
  if (Object.values(ab).some((v) => v != null)) r.apertura = Object.fromEntries(Object.entries(ab).filter(([, v]) => v != null));
  return r;
}
/** Evento de ESPN → registro de la biblioteca (vale para todos los deportes de equipo). */
export function registro(ev, deporte, liga) {
  const c = ev?.competitions?.[0]; if (!c) return null;
  const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away');
  if (!h || !a) return null;
  const st = c.status?.type || ev.status?.type || {};
  const r = { id: `${liga}:${ev.id}`, deporte, liga, fecha: ev.date, estado: st.state || null, terminado: !!st.completed,
    local: h.team?.displayName, visitante: a.team?.displayName, gl: num(h.score), gv: num(a.score),
    periodos: { l: (h.linescores || []).map((x) => num(x.value ?? x.displayValue)), v: (a.linescores || []).map((x) => num(x.value ?? x.displayValue)) },
    cuotas: cuotas((c.odds || [])[0]), sede: c.venue?.fullName || null, asistencia: num(c.attendance) };
  if (deporte === 'futbol') {
    // goles con minuto (y si fue de penalti o en propia), tarjetas rojas
    const det = c.details || [];
    r.goles = det.filter((d) => d.scoringPlay).map((d) => ({ min: num(d.clock?.value) != null ? Math.floor(num(d.clock.value) / 60) + 1 : null, txt: d.clock?.displayValue || null,
      equipo: d.team?.id === h.team?.id ? 'l' : 'v', pen: !!d.penaltyKick, propia: !!d.ownGoal }));
    r.rojas = det.filter((d) => d.redCard).map((d) => ({ txt: d.clock?.displayValue || null, equipo: d.team?.id === h.team?.id ? 'l' : 'v' }));
    const ht = r.goles.filter((g) => g.min != null && (g.min <= 45 || /^45'?\+/.test(g.txt || '')));
    r.descanso = r.goles.every((g) => g.min != null) ? [ht.filter((g) => g.equipo === 'l').length, ht.filter((g) => g.equipo === 'v').length] : null;
    const est = (x) => Object.fromEntries((x.statistics || []).map((s) => [s.name, num(s.displayValue)]));
    r.estadisticas = { l: est(h), v: est(a) };
  }
  return r;
}
export const DEPORTES = [['baloncesto', 'basketball/nba', 'nba'], ['baloncesto', 'basketball/wnba', 'wnba'], ['hockey', 'hockey/nhl', 'nhl'],
  ['beisbol', 'baseball/mlb', 'mlb'], ['futbol_americano', 'football/nfl', 'nfl']];

/** Guarda registros por mes sustituyendo los que ya existían con el mismo id. Devuelve cuántos nuevos/actualizados. */
export function guardar(dir, fuente, regs) {
  const porMes = new Map();
  for (const r of regs) { const m = String(r.fecha || r.inicio || '').slice(0, 7); if (!/^\d{4}-\d\d$/.test(m)) continue; (porMes.get(m) || porMes.set(m, []).get(m)).push(r); }
  let n = 0;
  for (const [m, rs] of porMes) {
    const f = path.join(dir, fuente, `${m}.jsonl`); fs.mkdirSync(path.dirname(f), { recursive: true });
    const prev = new Map(); try { for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l.trim()) { const o = JSON.parse(l); prev.set(o.id, o); } } catch {}
    for (const r of rs) { const o = prev.get(r.id); if (!o || JSON.stringify(o) !== JSON.stringify({ ...o, ...r })) n++; prev.set(r.id, o ? { ...o, ...sinVacios(r), ...(o.precios && r.precios ? { precios: mezclarPrecios(o.precios, r.precios) } : {}) } : r); }
    fs.writeFileSync(f, [...prev.values()].sort((a, b) => String(a.fecha || a.inicio).localeCompare(String(b.fecha || b.inicio))).map((o) => JSON.stringify(o)).join('\n') + '\n');
  }
  return n;
}
// un dato que ya teníamos (p. ej. las cuotas de antes del partido) no se borra cuando ESPN deja de mandarlo
const sinVacios = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v != null));
// esports: se guarda la serie de precios (cada foto con su hora) para tener apertura, movimiento y cierre
function mezclarPrecios(a, b) { const m = new Map([...a, ...b].map((x) => [x[0], x])); return [...m.values()].sort((x, y) => x[0] - y[0]).slice(-200); }

export async function recoger(dir, dias = 2, fetchFn = globalThis.fetch, ahora = new Date()) {
  const resumen = {}, errores = [];
  const fechas = Array.from({ length: dias + 2 }, (_, k) => new Date(ahora.getTime() - (dias - k) * 86400000));   // de -dias a +1 (cuotas de mañana)
  const futbol = [];
  // todas las ligas con historia en la tabla del directo y las que aún no llegan al mínimo (para que vayan sumando datos)
  const T = tablaDirecto(), ligas = [...new Set([...Object.keys(LIGAS), ...Object.keys(T.ligas || {}), ...(T.recoger || []), ...NUEVAS])].filter((k) => !k.startsWith('ls.'));
  for (const lg of ligas) for (const d of fechas) {
    try { for (const ev of (await json(fetchFn, `${ESPN}/soccer/${lg}/scoreboard?dates=${ymd(d)}`)).events || []) { const r = registro(ev, 'futbol', lg); if (r) futbol.push(r); } }
    catch (e) { errores.push(`futbol ${lg}: ${e.message}`); }
  }
  resumen.futbol = guardar(dir, 'espn_futbol', futbol);
  for (const [dep, ruta, lg] of DEPORTES) {
    const regs = [];
    for (const d of fechas) {
      try { for (const ev of (await json(fetchFn, `${ESPN}/${ruta}/scoreboard?dates=${ymd(d)}`)).events || []) { const r = registro(ev, dep, lg); if (r) regs.push(r); } }
      catch (e) { errores.push(`${lg}: ${e.message}`); }
    }
    resumen[lg] = guardar(dir, `espn_${lg}`, regs);
  }
  // tenis: cada torneo trae sus partidos (individuales) en groupings
  for (const t of ['atp', 'wta']) {
    const regs = [];
    for (const d of fechas) {
      try {
        for (const ev of (await json(fetchFn, `${ESPN}/tennis/${t}/scoreboard?dates=${ymd(d)}`)).events || []) {
          for (const gr of ev.groupings || [{ competitions: ev.competitions }]) for (const c of gr.competitions || []) {
            const ps = c.competitors || []; if (ps.length !== 2) continue;
            const nom = (p) => p.athlete?.displayName || p.team?.displayName || null;
            regs.push({ id: `${t}:${c.id}`, deporte: 'tenis', circuito: t, torneo: ev.name || null, ronda: c.round?.displayName || gr.grouping?.displayName || null,
              fecha: c.date || ev.date, terminado: !!c.status?.type?.completed, j1: nom(ps[0]), j2: nom(ps[1]),
              ganador: ps[0].winner ? 1 : ps[1].winner ? 2 : null, sets: ps.map((p) => (p.linescores || []).map((x) => num(x.value))), superficie: c.venue?.court || null });
          }
        }
      } catch (e) { errores.push(`tenis ${t}: ${e.message}`); }
    }
    resumen[`tenis_${t}`] = guardar(dir, `espn_tenis_${t}`, regs);
  }
  // esports: foto de precios de los abiertos + resultados de los cerrados recientes
  const esp = [], foto = Math.floor(ahora.getTime() / 1000);
  for (const [j, s] of Object.entries(SERIES)) {
    for (const cerrado of [false, true]) {
      try {
        const q = cerrado ? `closed=true&limit=300&order=endDate&ascending=false` : `closed=false&limit=500`;
        for (const ev of await json(fetchFn, `${POLY}/events?series_id=${s}&${q}`)) {
          const p = partido(ev, j); if (!p || !Number.isFinite(p.inicio)) continue;
          if (cerrado && p.inicio < ahora.getTime() - (dias + 1) * 86400000) continue;
          esp.push({ id: `${j}:${p.id}`, deporte: 'esports', juego: j, inicio: new Date(p.inicio).toISOString(), equipos: p.eq, bo: p.bo, torneo: p.torneo,
            cerrado: p.cerrado, ganador: p.ganador, ...(p.cerrado ? {} : { precios: [[foto, ...p.precios]] }) });
        }
      } catch (e) { errores.push(`esports ${j}: ${e.message}`); }
    }
  }
  resumen.esports = guardar(dir, 'polymarket_esports', esp);
  return { resumen, errores };
}

async function main() {
  const dir = process.argv[2] || 'biblioteca_vivo', dias = Number(process.argv[3] || 2);
  const { resumen, errores } = await recoger(dir, dias);
  console.log('Biblioteca viva: registros nuevos o actualizados →', JSON.stringify(resumen));
  if (errores.length) console.log(`Avisos (${errores.length}):\n  ${errores.slice(0, 15).join('\n  ')}`);
  if (Object.values(resumen).every((n) => n === 0) && errores.length > 20) { console.error('No se ha podido recoger nada'); process.exitCode = 1; }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
