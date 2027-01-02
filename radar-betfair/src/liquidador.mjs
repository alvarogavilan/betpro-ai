#!/usr/bin/env node
// Liquidador: mira los picks pendientes del libro (registro.mjs), comprueba con fuentes gratis si el evento ha terminado
// (ESPN para NBA y fútbol, Polymarket para esports), manda a Telegram ✅/❌ con el marcador y, a partir de las 23:45
// (hora de España), el resumen detallado del día. Lo llaman el vigilante del directo (cada 10 min) y el resumen de la mañana.
// Uso: node src/liquidador.mjs <dir registro>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pausaManual } from './plan.mjs';
import { leer, guardar, sincronizar, diaMadrid, horaMadrid, esReal, cuenta, precioConfirmado } from './registro.mjs';
import { registro as regEspn } from './recolector.mjs';
import { veredictoLab } from './laboratorio-directo.mjs';
import { golesLS } from './livescore.mjs';
import { API as POLY, partido as partidoPoly, normEq } from './esports.mjs';
import { enviarTelegram, trocear } from './envio.mjs';
import { liquidarDobles, lineaDobles } from './dobles-viento.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const eu = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x)).toLocaleString('es-ES')} €`;
const c2 = (x) => Number(x).toFixed(2).replace('.', ',');
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
const ARRANQUE = '2026-12-03';   // primer día del libro (los picks de esa mañana se enviaron antes)
const ICONO = { nfl: '🏈 NFL', nba: '🏀 NBA', ncaab: '👨‍⚖️ Árbitros NCAAB', pista: '🏟️ Pista NCAAB', descanso: '⏸️ Descanso NCAAB', beisbol: '⚾ Béisbol', ncaaf: '🏈 Gran favorito NCAAF', tarjeta: '🟨 Tarjeta de jugador', empate: '⚽ Empate', valor: '💶 Valor', directo: '⏱️ Directo', esports: '🎮 Esports', tenis: '🎾 Tenis', cubierto: '💰 Pago anticipado cubierto' };
async function json(fetchFn, url) {
  const r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json();
}
// football-data (Div) → ESPN
export const DIV_ESPN = { E0: 'eng.1', E1: 'eng.2', E2: 'eng.3', E3: 'eng.4', EC: 'eng.5', SC0: 'sco.1', SC1: 'sco.2', SC2: 'sco.3', SC3: 'sco.4',
  D1: 'ger.1', D2: 'ger.2', SP1: 'esp.1', SP2: 'esp.2', I1: 'ita.1', I2: 'ita.2', F1: 'fra.1', F2: 'fra.2', N1: 'ned.1', P1: 'por.1', B1: 'bel.1', T1: 'tur.1', G1: 'gre.1' };

// ------------------------------------------------------------------ nombres
const ALIAS = { man: 'manchester', utd: 'united', 'nott m': 'nottingham', nottm: 'nottingham', ath: 'athletic', sp: 'sporting', wolves: 'wolverhampton',
  qpr: 'queens park rangers', mgladbach: 'monchengladbach', "m gladbach": 'monchengladbach', psg: 'paris saint germain', inter: 'internazionale', fc: '', sd: '', cf: '', ac: '', afc: '', sc: '', ud: '', cd: '', rcd: '' };
export const tokens = (s) => normEq(s).split(' ').map((t) => (ALIAS[t] ?? t)).join(' ').split(' ').filter((t) => t.length >= 2);
/** Parecido de dos nombres de equipo (0-1): palabras iguales o una empieza por la otra (≥ 3 letras). */
export function parecido(a, b) {
  const A = tokens(a), B = tokens(b); if (!A.length || !B.length) return 0;
  const ok = (x, y) => x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
  const n = A.filter((x) => B.some((y) => ok(x, y))).length;
  return n / Math.min(A.length, B.length);
}
/** Evento de ESPN que mejor encaja con local/visitante (o null si ninguno encaja en los dos). */
export function buscarEvento(evs, local, visitante) {
  let mejor = null, pm = 0;
  for (const ev of evs) {
    const c = ev.competitions?.[0], h = c?.competitors?.find((x) => x.homeAway === 'home'), a = c?.competitors?.find((x) => x.homeAway === 'away');
    if (!h || !a) continue;
    const s1 = parecido(local, h.team?.displayName) , s2 = parecido(visitante, a.team?.displayName);
    const s = Math.min(Math.max(s1, parecido(local, h.team?.shortDisplayName || '')), Math.max(s2, parecido(visitante, a.team?.shortDisplayName || '')));
    if (s > pm) { pm = s; mejor = ev; }
  }
  return pm >= 0.5 ? mejor : null;
}

// ------------------------------------------------------------------ resultado de cada tipo
async function eventosDia(fetchFn, ruta, t) {
  const out = [];
  for (const d of [t - 86400000, t, t + 86400000]) { try { out.push(...((await json(fetchFn, `${ESPN}/${ruta}/scoreboard?dates=${ymd(d)}`)).events || [])); } catch {} }
  return out;
}
const terminado = (ev) => !!(ev.competitions?.[0]?.status?.type?.completed || ev.status?.type?.completed);
const goles = (ev) => { const c = ev.competitions[0], h = c.competitors.find((x) => x.homeAway === 'home'), a = c.competitors.find((x) => x.homeAway === 'away'); return [Number(h.score), Number(a.score)]; };

/** Devuelve {estado: 'ganada'|'perdida'|'nula', marcador, detalle} o null si aún no ha terminado / no se encuentra. */
// Tenis: resultados de TML (copia diaria y gratuita en GitHub, mismo origen que los datos del modelo)
export const TML = 'https://raw.githubusercontent.com/gmalbert/tennis-predictions/main/tml-data';
export const claveTenis = (nombre) => { const q = String(nombre).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
  return q.length > 1 ? q.slice(1).join('').replace(/[^a-z]/g, '') + '_' + q[0][0] : q.join('').replace(/[^a-z]/g, ''); };
export function csvFilas(txt) {
  const campos = (l) => { const o = []; let c = '', q = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch; }
    o.push(c); return o; };
  const lin = txt.split(/\r?\n/).filter(Boolean), cab = campos(lin[0]);
  return lin.slice(1).map((l) => { const c = campos(l); return Object.fromEntries(cab.map((h, i) => [h, c[i] ?? ''])); });
}
const cacheTml = new Map();
async function tmlAno(fetchFn, ano) {
  if (!cacheTml.has(ano)) cacheTml.set(ano, (async () => { let f = [];
    for (const n of [`${ano}.csv`, `${ano}_challenger.csv`]) { try { const r = await fetchFn(`${TML}/${n}`, { signal: AbortSignal.timeout(30000) }); if (r.ok) f = f.concat(csvFilas(await r.text())); } catch {} }
    return f; })());
  return cacheTml.get(ano);
}
/** Resultado de un aviso del directo con el marcador al descanso y los goles de la 1ª parte ({min, txt?}). */
export function veredictoDirecto(descanso, g1, R, r) {
  const ht = descanso[0] + descanso[1], marcador = `${descanso[0]}-${descanso[1]} al descanso`;
  const mins = g1.map((g) => (g.txt || `${g.min}'`).replace(/'$/, '').replace(/'\+/, '+')).map((t) => `${t}'`);
  const minAviso = Number(R.minuto ?? (String(r.seleccion).match(/min (\d+)/) || [])[1]);
  const tercero = g1[2];
  const detalle = `${ht} goles en la 1ª parte${mins.length ? ` (min ${mins.join(', ')})` : ''}${Number.isFinite(minAviso) ? ` · aviso en el min ${minAviso}` : ''}`;
  // si el 3.er gol llegó ANTES del minuto del aviso (retraso del marcador), esa apuesta no se podía hacer a esa cuota: nula
  if (ht >= 3 && tercero && Number.isFinite(minAviso) && tercero.min < minAviso) {
    return { estado: 'nula', marcador, detalle: `${detalle} · el 3.er gol fue antes del aviso: no se podía apostar a esa cuota` };
  }
  return { estado: ht >= 3 ? 'ganada' : 'perdida', marcador, detalle };
}
export async function resultado(r, fetchFn = globalThis.fetch) {
  const R = r.resolver || {}, t = Date.parse(r.inicio || r.enviado);
  if (r.tipo === 'nba') {
    const evs = await eventosDia(fetchFn, 'basketball/nba', t - 5 * 3600000);
    // en la NBA el apodo (última palabra) es único: «Clippers», «Lakers», «76ers»…
    const apodo = (s) => normEq(s).split(' ').pop();
    const ev = evs.find((e) => { const c = e.competitions?.[0]; const h = c?.competitors?.find((x) => x.homeAway === 'home'), a = c?.competitors?.find((x) => x.homeAway === 'away');
      return h && a && apodo(h.team?.displayName) === apodo(R.home) && apodo(a.team?.displayName) === apodo(R.away) && Math.abs(Date.parse(e.date) - t) < 36 * 3600000; });
    if (!ev || !terminado(ev)) return null;
    const [hs, as] = goles(ev), tot = hs + as, mar = hs - as;
    const d = R.mercado === 'total' ? (R.lado === 'OVER' ? tot - R.linea : R.linea - tot) : (R.lado === 'LOCAL' ? mar + R.linea : -mar - R.linea);
    return { estado: d > 0 ? 'ganada' : d < 0 ? 'perdida' : 'nula', marcador: `${hs}-${as}`, detalle: R.mercado === 'total' ? `${tot} puntos` : `diferencia ${mar > 0 ? '+' : ''}${mar} para el local` };
  }
  if (r.tipo === 'nfl') {
    const ev = (await eventosDia(fetchFn, 'football/nfl', t)).find((e) => String(e.id) === String(R.evento));
    if (!ev || !terminado(ev)) return null;
    const [hs, as] = goles(ev), tot = hs + as, d = R.lado === 'UNDER' ? R.linea - tot : tot - R.linea;
    return { estado: d > 0 ? 'ganada' : d < 0 ? 'perdida' : 'nula', marcador: `${hs}-${as}`, detalle: `${tot} puntos (línea ${R.linea})`,
      ...(R.otras?.length ? { otras: R.otras.map((l) => ({ linea: l, estado: tot < l ? 'ganada' : tot > l ? 'perdida' : 'nula' })) } : {}) };
  }
  if (r.tipo === 'ncaab' || r.tipo === 'pista' || r.tipo === 'descanso' || r.tipo === 'vivo') {   // árbitros, pista, descanso y en directo: total de puntos con el resumen de ESPN del propio partido
    let j; try { j = await json(fetchFn, `${ESPN}/basketball/mens-college-basketball/summary?event=${R.evento}`); } catch { return null; }
    return (await import('./ncaab-aviso.mjs')).veredicto(j, R);
  }
  if (r.tipo === 'tarjeta') {   // tarjeta forzada: ¿vio tarjeta el jugador después del aviso?
    let j; try { j = await json(fetchFn, `${ESPN}/soccer/${R.liga}/summary?event=${R.evento}`); } catch { return null; }
    return (await import('./tarjeta-forzada.mjs')).veredicto(j, R, r.enviado);
  }
  if (r.tipo === 'ncaaf') {   // gran favorito del universitario: total de puntos con el resumen de ESPN
    let j; try { j = await json(fetchFn, `${ESPN}/football/college-football/summary?event=${R.evento}`); } catch { return null; }
    return (await import('./ncaab-aviso.mjs')).veredicto(j, R);
  }
  if (r.tipo === 'beisbol') {   // frío, viento y calor: total de carreras con el resumen de ESPN
    let j; try { j = await json(fetchFn, `${ESPN}/baseball/${R.liga}/summary?event=${R.evento}`); } catch { return null; }
    if (R.linea == null) { const B = await import('./beisbol-tiempo.mjs'), to = B.totalDe(j.pickcenter); if (to > 0) B.conLinea(r, to); }   // avisado sin línea: se busca en la ficha del partido
    const v = (await import('./ncaab-aviso.mjs')).veredicto(j, R); if (!v || v.estado === 'nula') return v;
    if (R.linea == null) return null;
    v.detalle = v.detalle.replace('puntos', 'carreras');
    return (await import('./beisbol-tiempo.mjs')).nulo(j, R) ? { estado: 'nula', marcador: v.marcador, detalle: 'no se jugaron 9 entradas: se devuelve' } : v;
  }
  if (r.tipo === 'valor') {
    const lg = DIV_ESPN[R.div]; if (!lg) return null;
    const ev = buscarEvento(await eventosDia(fetchFn, `soccer/${lg}`, t), R.local, R.visitante);
    if (!ev || !terminado(ev)) return null;
    const [hs, as] = goles(ev), ok = R.lado === 'H' ? hs > as : as > hs;
    return { estado: ok ? 'ganada' : 'perdida', marcador: `${hs}-${as}`, detalle: hs === as ? 'empate' : hs > as ? 'ganó el local' : 'ganó el visitante' };
  }
  if (r.tipo === 'cubierto') {   // dos apuestas (Bet365 a favor + Betfair en contra): el neto sale del marcador y de si llegó a ir 2 goles arriba
    const { resultadoEspn } = await import('./pago-anticipado.mjs'), { netoCubierto } = await import('./cubierto-aviso.mjs');
    const x = await resultadoEspn({ div: R.div, inicio: r.inicio, local: R.local, visitante: R.visitante }, { fetchFn });
    if (!x) return null;
    if (x.estado !== 'final') return /ESPN/.test(x.motivo || '') ? null : { estado: 'nula', neto: 0, marcador: '', detalle: 'aplazado o suspendido: las dos casas devuelven' };
    const n = netoCubierto(r, x);
    return { estado: n.neto > 0 ? 'ganada' : 'perdida', neto: n.neto, premio: n.premio, marcador: x.marcador.join('-'),
      detalle: n.premio ? 'se puso 2 goles arriba y no ganó: cobras en las dos casas' : n.dos ? 'se puso 2 arriba y ganó: una casa compensa a la otra' : 'no llegó a ir 2 goles arriba' };
  }
  if (r.tipo === 'empate') {
    const lg = DIV_ESPN[R.div]; if (!lg) return null;
    const ev = buscarEvento(await eventosDia(fetchFn, `soccer/${lg}`, t), R.local, R.visitante);
    if (!ev || !terminado(ev)) return null;
    const [hs, as] = goles(ev);
    return { estado: hs === as ? 'ganada' : 'perdida', marcador: `${hs}-${as}`, detalle: hs === as ? 'empate' : hs > as ? 'ganó el local' : 'ganó el visitante' };
  }
  if (r.tipo === 'directo' && String(R.liga).startsWith('ls.')) {
    let g; try { g = await golesLS(String(R.evento).replace(/^ls/, ''), fetchFn); } catch { return null; }
    if (!g?.descanso) return null;
    return veredictoDirecto(g.descanso, g.goles.map((x) => ({ min: x.min })), R, r);
  }
  if (r.tipo === 'directo_lab' && String(R.liga).startsWith('ls.')) {
    // LiveScore no dice en el detalle si el partido terminó: el pick se apunta en la 2.ª parte (o la 1.ª con min 26-30),
    // así que 3 h después del aviso el partido ya acabó seguro
    let g; try { g = await golesLS(String(R.evento).replace(/^ls/, ''), fetchFn); } catch { return null; }
    if (R.mercado === 'ht') return g?.descanso ? veredictoLab(R, null, g.descanso) : null;
    if (!g?.fin || Date.now() - t < 3 * 3600000) return null;
    return veredictoLab(R, g.fin, null);
  }
  if (r.tipo === 'directo_lab') {
    let ev = null;
    for (const d of [Date.parse(R.dia), Date.parse(R.dia) - 86400000, Date.parse(R.dia) + 86400000]) {
      try { ev = ((await json(fetchFn, `${ESPN}/soccer/${R.liga}/scoreboard?dates=${ymd(d)}`)).events || []).find((e) => String(e.id) === R.evento); } catch {}
      if (ev) break;
    }
    if (!ev) return null;
    const st = ev.competitions?.[0]?.status || ev.status, x = regEspn(ev, 'futbol', R.liga);
    if (R.mercado === 'ht') {
      if (!(terminado(ev) || Number(st?.period) >= 2 || /half/i.test(st?.type?.name || '')) || !x?.descanso) return null;
      return veredictoLab(R, null, x.descanso);
    }
    if (!terminado(ev)) return null;
    return veredictoLab(R, goles(ev), null);
  }
  if (r.tipo === 'directo') {
    let ev = null;
    // el día guardado es UTC y ESPN agrupa por fecha local de América: un partido de las 00:26 UTC del 6 está en el 5
    for (const d of [Date.parse(R.dia), Date.parse(R.dia) - 86400000, Date.parse(R.dia) + 86400000]) {
      try { ev = ((await json(fetchFn, `${ESPN}/soccer/${R.liga}/scoreboard?dates=${ymd(d)}`)).events || []).find((e) => String(e.id) === R.evento); } catch {}
      if (ev) break;
    }
    if (!ev) return null;
    const st = ev.competitions?.[0]?.status || ev.status, x = regEspn(ev, 'futbol', R.liga);
    const pasoDescanso = terminado(ev) || Number(st?.period) >= 2 || /half/i.test(st?.type?.name || '');
    if (!pasoDescanso || !x?.descanso) return null;
    const g1 = (x.goles || []).filter((g) => g.min != null && (g.min <= 45 || /^45'?\+/.test(g.txt || '')));
    return veredictoDirecto(x.descanso, g1, R, r);
  }
  if (r.tipo === 'tenis') {
    const filas = await tmlAno(fetchFn, new Date(t).getUTCFullYear());
    const k = (x) => claveTenis(x), j = k(R.jugador), v = k(R.rival);
    const fila = filas.find((x) => { const d = Date.parse(`${x.tourney_date.slice(0, 4)}-${x.tourney_date.slice(4, 6)}-${x.tourney_date.slice(6, 8)}T00:00:00Z`);
      return d <= t + 86400000 && t - d < 20 * 86400000 && ((k(x.winner_name) === j && k(x.loser_name) === v) || (k(x.winner_name) === v && k(x.loser_name) === j)); });
    if (!fila) return null;
    if (/RET|W\/O|DEF|ABN|unfinished/i.test(fila.score || '')) return { estado: 'nula', marcador: fila.score, detalle: 'el partido no se terminó: Bet365 anula la apuesta' };
    const gano = k(fila.winner_name) === j;
    return { estado: gano ? 'ganada' : 'perdida', marcador: fila.score, detalle: `ganó ${fila.winner_name}` };
  }
  if (r.tipo === 'esports') {
    let ev; try { ev = await json(fetchFn, `${POLY}/events/${R.evento}`); } catch { return null; }
    const p = partidoPoly(ev, R.juego); if (!p || p.ganador == null) return null;
    return { estado: p.ganador === R.lado ? 'ganada' : 'perdida', marcador: `ganó ${p.eq[p.ganador]}`, detalle: '' };
  }
  return null;
}
/** Si apuntaste la cuota que cogiste de verdad (cuotaTomada), el beneficio se calcula con ella. */
export const cuotaReal = (r) => r.cuotaTomada || r.cuota;
export const beneficio = (r) => (Number.isFinite(r.neto) ? r.neto : r.estado === 'ganada' ? r.importe * (cuotaReal(r) - 1) : r.estado === 'perdida' ? -r.importe : 0);

/** Las cubiertas suman dinero pero no cuentan como acierto o fallo: perder unos euros es su resultado normal. */
const sencilla = (r) => r.tipo !== 'cubierto';
// ------------------------------------------------------------------ mensajes
export function textoResultado(r) {
  if (r.tipo === 'cubierto') return `${r.premio ? '🎉 <b>PREMIO</b>' : r.estado === 'nula' ? '↩️ <b>NULA</b>' : '▫️ <b>SIN PREMIO</b> (lo normal)'}${r.num ? ` · <b>nº ${r.num}</b>` : ''} · 💰 PAGO ANTICIPADO CUBIERTO\n` +
    `<b>${esc(r.partido)}</b>\nResultado: ${esc(r.marcador)}${r.detalle ? ` (${esc(r.detalle)})` : ''}\nEntre las dos casas: <b>${eu(beneficio(r))}</b>`;
  const cab = (r.papel ? '📝 <i>En papel (especialista en pausa, no se apostó)</i>\n' : '') + (r.estado === 'ganada' ? '✅ <b>GANADA</b>' : r.estado === 'perdida' ? '❌ <b>PERDIDA</b>' : '↩️ <b>NULA</b> (se devuelve)');
  return `${cab}${r.num ? ` · <b>nº ${r.num}</b>` : ''} · ${r.tipo === 'nfl' ? '🌬️ VIENTO NFL' : (ICONO[r.tipo] || r.tipo)}\n<b>${esc(r.partido)}</b> · ${esc(r.seleccion)}\n` +
    `Resultado: ${esc(r.marcador)}${r.detalle ? ` (${esc(r.detalle)})` : ''}\n` +
    (r.otras?.length ? `Si echaste otra: ${r.otras.map((x) => `Menos de ${String(x.linea).replace('.', ',')} ${{ ganada: '✅', perdida: '❌', nula: '↩️' }[x.estado]}`).join(' · ')}\n` : '') +
    (precioConfirmado(r) ? `${eu(beneficio(r))} con ${Math.round(r.importe)} € a cuota ${c2(cuotaReal(r))}` : `Solo vale si te pagaron ≥ ${c2(cuotaReal(r))}. No pude comprobar el precio, así que no suma en el balance.`);
}
export function textoDia(dia, recs, mes = [], total = [], corregido = false, dobles = '') {
  const f = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${dia}T12:00:00Z`));
  const l = [`📒 <b>RESUMEN DEL DÍA</b> · ${f}${corregido ? ' · <b>CORREGIDO</b>' : ''}`, ''];
  if (corregido) l.push('<i>El primer resumen se dejó fuera algunos avisos del directo que no se guardaron a tiempo. Este es el bueno.</i>', '');
  if (dia === ARRANQUE) l.push('<i>El libro de resultados empezó hoy por la tarde: los picks de la mañana no están incluidos.</i>', '');
  recs = recs.filter(esReal);
  // las pruebas en papel no se mencionan en Telegram (petición del 23/12/2026): se ven en la app
  if (!recs.length) l.push('Hoy no se mandó ningún pick con dinero: ninguno tenía ventaja suficiente. No apostar también es parte del método.');
  const linea = (r) => { const ic = r.estado === 'ganada' ? '✅' : r.estado === 'perdida' ? '❌' : r.estado === 'nula' ? '↩️' : '⏳';
    return `${ic} ${r.num ? `<b>${r.num}.</b> ` : ''}${ICONO[r.tipo] || r.tipo} · ${esc(r.partido)}\n    ${esc(r.seleccion)} · cuota ${c2(cuotaReal(r))} · ${Math.round(r.importe)} €` +
      (r.estado === 'pendiente' ? ' · se juega más tarde: te llega el resultado al terminar' : ` · ${esc(r.marcador)} → ${precioConfirmado(r) ? `<b>${eu(beneficio(r))}</b>` : 'no suma: no consta que se pagara la cuota mínima'}`); };
  const porNum = (a, b) => (a.num ?? 999) - (b.num ?? 999) || String(a.enviado).localeCompare(String(b.enviado));
  const viento = recs.filter((r) => r.tipo === 'nfl').sort(porNum), resto = recs.filter((r) => r.tipo !== 'nfl').sort(porNum);
  if (viento.length) { l.push('🌬️ <b>MÉTODO VIENTO NFL</b> (el principal)'); for (const r of viento) l.push(linea(r)); l.push(''); }
  if (resto.length) { if (viento.length) l.push('<b>Resto de picks con dinero</b>'); for (const r of resto) l.push(linea(r)); }
  const cer = recs.filter((r) => r.estado !== 'pendiente' && cuenta(r)), sen = cer.filter(sencilla), g = sen.filter((r) => r.estado === 'ganada').length, p = sen.filter((r) => r.estado === 'perdida').length;
  const bal = cer.reduce((s, r) => s + beneficio(r), 0), ap = cer.reduce((s, r) => s + r.importe, 0);
  const pend = recs.filter((r) => r.estado === 'pendiente' && !r.papel).length;
  if (recs.length) {
    l.push('', `<b>Hoy:</b> ${g} ganadas · ${p} perdidas${sen.length - g - p ? ` · ${sen.length - g - p} nulas` : ''}${cer.length > sen.length ? ` · ${cer.length - sen.length} de pago anticipado (${cer.filter((r) => r.premio).length} con premio)` : ''}${pend ? ` · ${pend} pendientes` : ''}`);
    l.push(`<b>Balance del día:</b> ${eu(bal)}${ap ? ` sobre ${Math.round(ap).toLocaleString('es-ES')} € apostados (${(100 * bal / ap).toFixed(1).replace('.', ',')} %)` : ''}`);
    const porTipo = {}; for (const r of cer) { const k = r.tipo; porTipo[k] = (porTipo[k] || 0) + beneficio(r); }
    if (Object.keys(porTipo).length > 1) l.push(`Por tipo: ${Object.entries(porTipo).map(([k, v]) => `${ICONO[k] || k} ${eu(v)}`).join(' · ')}`);
  }
  const cm = mes.filter((r) => r.estado !== 'pendiente' && cuenta(r));
  if (cm.length) {
    const bm = cm.reduce((s, r) => s + beneficio(r), 0), am = cm.reduce((s, r) => s + r.importe, 0), gm = cm.filter((r) => sencilla(r) && r.estado === 'ganada').length;
    l.push(`<b>Mes en curso:</b> ${eu(bm)} · ${gm} de ${cm.filter(sencilla).length} acertadas${am ? ` · rendimiento ${(100 * bm / am).toFixed(1).replace('.', ',')} %` : ''}`);
  }
  const ct = total.filter((r) => (r.estado === 'ganada' || r.estado === 'perdida' || r.estado === 'nula') && cuenta(r));
  if (ct.length > cm.length) {
    const bt = ct.reduce((s, r) => s + beneficio(r), 0), at = ct.reduce((s, r) => s + r.importe, 0), gt = ct.filter((r) => sencilla(r) && r.estado === 'ganada').length;
    l.push(`<b>Desde el inicio:</b> ${eu(bt)} · ${gt} de ${ct.filter(sencilla).length} acertadas${at ? ` · rendimiento ${(100 * bt / at).toFixed(1).replace('.', ',')} %` : ''}`);
  }
  const vt = total.filter((r) => r.tipo === 'nfl' && !r.papel && ['ganada', 'perdida', 'nula'].includes(r.estado));
  if (vt.length) { const gv = vt.filter((r) => r.estado === 'ganada').length, pv = vt.filter((r) => r.estado === 'perdida').length, bv = vt.reduce((s, r) => s + beneficio(r), 0), av = vt.reduce((s, r) => s + r.importe, 0);
    l.push(`🌬️ <b>Viento NFL desde el inicio:</b> ${gv} ganadas · ${pv} perdidas · ${eu(bv)}${av ? ` (${(100 * bv / av).toFixed(1).replace('.', ',')} %)` : ''}`); }
  const at2 = ct.filter((r) => r.tipo === 'ncaab');
  if (at2.length) l.push(`👨‍⚖️ <b>Árbitros NCAAB desde el inicio:</b> ${at2.filter((r) => r.estado === 'ganada').length} de ${at2.length} acertadas · ${eu(at2.reduce((s, r) => s + beneficio(r), 0))}`);
  const pi = ct.filter((r) => r.tipo === 'pista' && !r.papel);
  if (pi.length) l.push(`🏟️ <b>Pista NCAAB desde el inicio:</b> ${pi.filter((r) => r.estado === 'ganada').length} de ${pi.length} acertadas · ${eu(pi.reduce((s, r) => s + beneficio(r), 0))}`);
  const de = ct.filter((r) => r.tipo === 'descanso' && !r.papel);
  if (de.length) l.push(`⏸️ <b>Descanso NCAAB desde el inicio:</b> ${de.filter((r) => r.estado === 'ganada').length} de ${de.length} acertadas · ${eu(de.reduce((s, r) => s + beneficio(r), 0))}`);
  const vi = ct.filter((r) => r.tipo === 'vivo' && !r.papel);
  if (vi.length) l.push(`⚡ <b>En directo NCAAB desde el inicio:</b> ${vi.filter((r) => r.estado === 'ganada').length} de ${vi.length} acertadas · ${eu(vi.reduce((s, r) => s + beneficio(r), 0))}`);
  const bb = ct.filter((r) => r.tipo === 'beisbol' && !r.papel);
  if (bb.length) l.push(`⚾ <b>Béisbol (tiempo) desde el inicio:</b> ${bb.filter((r) => r.estado === 'ganada').length} de ${bb.length} acertadas · ${eu(bb.reduce((s, r) => s + beneficio(r), 0))}`);
  const cb = ct.filter((r) => r.tipo === 'cubierto');
  if (cb.length) l.push(`💰 <b>Pago anticipado cubierto desde el inicio:</b> ${cb.filter((r) => r.premio).length} premios en ${cb.length} · ${eu(cb.reduce((s, r) => s + beneficio(r), 0))}`);
  if (dobles) l.push(dobles);
  l.push('', '<i>Cálculo a la cuota mínima de cada pick. Si te dieron más, ganaste algo más: apúntalo en la app (Mis apuestas).</i>');
  return l.join('\n');
}

// ------------------------------------------------------------------ historial público (README de la rama registro-picks)
const md = (x) => String(x ?? '').replace(/\|/g, '/').replace(/[\r\n]+/g, ' ');
const eur = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2).replace('.', ',')} €`;
/** Tabla con todos los picks enviados y su resultado, el balance por tipo y por mes. Sirve de prueba pública y comprobable. */
export function libroMd(recs, ahora = new Date()) {
  const cer = recs.filter((r) => ['ganada', 'perdida', 'nula'].includes(r.estado) && cuenta(r));
  const tot = (xs) => { const b = xs.reduce((s, r) => s + beneficio(r), 0), a = xs.reduce((s, r) => s + r.importe, 0), g = xs.filter((r) => r.estado === 'ganada').length;
    return `${xs.length} | ${g} | ${xs.filter((r) => r.estado === 'perdida').length} | ${Math.round(a)} € | ${eur(b)} | ${a ? (100 * b / a).toFixed(1).replace('.', ',') : '0'} %`; };
  const l = ['# Libro de picks', '', `Todos los picks enviados a Telegram y su resultado, liquidados solos al terminar cada evento a la cuota mínima indicada. El directo solo suma cuando consta que el mercado pagaba esa cuota. Actualizado: ${ahora.toISOString().slice(0, 16).replace('T', ' ')} UTC.`, '',
    '## Balance', '', '| | Picks | Ganadas | Perdidas | Apostado | Beneficio | Rendimiento |', '|---|---|---|---|---|---|---|', `| **Total** | ${tot(cer)} |`];
  for (const t of [...new Set(cer.map((r) => r.tipo))].sort()) l.push(`| ${md(t)} | ${tot(cer.filter((r) => r.tipo === t))} |`);
  for (const m of [...new Set(cer.map((r) => diaMadrid(r.enviado).slice(0, 7)))].sort().reverse()) l.push(`| ${m} | ${tot(cer.filter((r) => diaMadrid(r.enviado).startsWith(m)))} |`);
  const cv = recs.filter((r) => Number.isFinite(r.clv));
  if (cv.length) l.push('', `**CLV de los empates** (cuota del pick frente a la cuota justa de cierre de Pinnacle): ${(100 * cv.reduce((s, r) => s + r.clv, 0) / cv.length).toFixed(1).replace('.', ',')} % de media en ${cv.length} picks · ${cv.filter((r) => r.clv > 0).length} mejores que el cierre. Positivo sostenido = ventaja real.`);
  l.push('', '## Picks', '', '| Día | Tipo | Partido | Apuesta | Cuota | Importe | Resultado | Beneficio |', '|---|---|---|---|---|---|---|---|');
  let acum = 0;
  const filas = [...recs].filter((r) => r.estado !== 'sin_resultado').sort((a, b) => String(a.enviado).localeCompare(String(b.enviado)))
    .map((r) => { if (cuenta(r)) acum += beneficio(r); const est = { ganada: '✅', perdida: '❌', nula: '↩️' }[r.estado] || '⏳';
      return `| ${diaMadrid(r.enviado)} | ${md(r.tipo)} | ${md(r.partido)} | ${md(r.seleccion)} | ${c2(cuotaReal(r))} | ${Math.round(r.importe)} € | ${est} ${md(r.marcador || '')} | ${r.estado === 'pendiente' ? '' : precioConfirmado(r) ? eur(beneficio(r)) : 'no suma (precio sin confirmar)'} |`; });
  l.push(...filas.reverse(), '');
  return l.join('\n');
}

// ------------------------------------------------------------------ ciclo
/** Liquida lo pendiente, manda los resultados y, si toca, el resumen del día. Devuelve {liquidados, resumen}. */
export async function ciclo(dir, { fetchFn = globalThis.fetch, enviar = enviarTelegram, ahora = new Date(), log = console.log } = {}) {
  // primero se trae lo que hayan apuntado otros procesos (picks de la mañana, de la tarde, del directo…) y se sube lo pendiente
  sincronizar(dir, `Libro ${ahora.toISOString().slice(0, 16)}Z`, log);
  const recs = leer(dir, 40), nuevos = [];
  // si el usuario para las cubiertas, las que ya estaban enviadas pasan a papel: ni mensaje ni balance
  if (pausaManual('PAGO_CUBIERTO')) for (const r of recs) if (r.tipo === 'cubierto' && r.estado === 'pendiente' && !r.papel) { r.papel = true; guardar(r); }
  for (const r of recs.filter((x) => x.estado === 'pendiente')) {
    const ini = Date.parse(r.inicio || r.enviado);
    if (Number.isFinite(ini) && ahora - ini < (r.tipo === 'directo' ? 30 * 60000 : 100 * 60000)) continue;   // aún no puede haber acabado
    let res = null; try { res = await resultado(r, fetchFn); } catch (e) { log(`liquidador ${r.id}: ${e.message}`); }
    if (!res) { if (!(ahora - ini > 4 * 86400000)) continue; if (!esReal(r)) { r.estado = 'sin_resultado'; guardar(r); continue; } res = { estado: 'nula', marcador: '', detalle: r.resolver && 'linea' in r.resolver && r.resolver.linea == null ? 'sin línea publicada: no se puede comprobar y no suma' : 'no consta que se jugara: la casa debería devolver el importe' }; }
    Object.assign(r, res, { liquidado: ahora.toISOString() }); nuevos.push(r);
  }
  // un mensaje por pick; cada uno se guarda en cuanto llega (si Telegram falla a mitad, los que faltan se reintentan sin repetir los ya enviados)
  const avisados = [];
  for (const r of nuevos) {
    if (!esReal(r)) { guardar(r); continue; }   // papel y laboratorio: se liquidan sin mensaje (se ven en la app)
    if (!(await enviar(textoResultado(r), r.msg ? { responder: r.msg } : undefined))) { log('liquidador: Telegram no respondió; se reintentará'); break; }
    r.avisado = ahora.toISOString(); guardar(r); avisados.push(r);
  }
  if (avisados.length) log(`liquidador: ${avisados.length} resultados enviados`);
  if (avisados.length < nuevos.filter(esReal).length) { if (avisados.length) sincronizar(dir, `Resultados ${ahora.toISOString().slice(0, 16)}Z`); return { liquidados: avisados.length, resumen: false }; }
  let nd = 0; try { nd = await liquidarDobles(dir, enviar, ahora); } catch (e) { log(`liquidador dobles: ${e.message}`); }
  // resumen del día: a partir de las 23:45, o de madrugada si el de ayer no salió
  let resumen = false;
  const hoy = diaMadrid(ahora), min = horaMadrid(ahora);
  const dia = min >= 23 * 60 + 45 ? hoy : min < 6 * 60 ? diaMadrid(new Date(ahora - 86400000)) : null;
  const fr = dia && path.join(dir, 'resumenes', `${dia}.json`);
  if (dia && !fs.existsSync(fr)) {
    const delDia = leer(dir, 40).filter((r) => diaMadrid(r.enviado) === dia && r.estado !== 'sin_resultado');
    const delMes = leer(dir, 40).filter((r) => diaMadrid(r.enviado).slice(0, 7) === dia.slice(0, 7) && diaMadrid(r.enviado) <= dia);
    const fc = path.join(dir, 'resumenes', `${dia}.corregir`), corregido = fs.existsSync(fc);
    const t = textoDia(dia, delDia, delMes, leer(dir).filter((r) => diaMadrid(r.enviado) <= dia), corregido, lineaDobles(dir, dia));
    // el usuario solo quiere lo que hay que apostar (25/12/2026): un día sin picks con dinero se cierra sin mensaje
    const conDinero = delDia.some(esReal);
    let ok = true; if (conDinero) for (const x of trocear(t)) if (!(await enviar(x))) ok = false;
    if (ok) { fs.mkdirSync(path.dirname(fr), { recursive: true }); fs.writeFileSync(fr, JSON.stringify({ enviado: ahora.toISOString(), picks: delDia.length, corregido }) + '\n'); if (corregido) fs.rmSync(fc, { force: true }); resumen = true; log(`liquidador: resumen del ${dia} ${conDinero ? 'enviado' : 'cerrado sin mensaje (ningún pick con dinero)'}`); }
  }
  if (nuevos.length || resumen || nd) {
    try { fs.writeFileSync(path.join(dir, 'README.md'), libroMd(leer(dir), ahora)); } catch (e) { log(`liquidador: README no actualizado (${e.message})`); }
    sincronizar(dir, `Resultados ${ahora.toISOString().slice(0, 16)}Z`);
  }
  return { liquidados: nuevos.length, resumen };
}

async function main() {
  const dir = process.argv[2] || 'registro';
  const r = await ciclo(dir);
  console.log(`liquidador: ${r.liquidados} liquidados${r.resumen ? ' · resumen del día enviado' : ''}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
