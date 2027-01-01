#!/usr/bin/env node
// Pago anticipado de Bet365 (fútbol, «2 goles de ventaja») + lay en el exchange: REGISTRO EN PAPEL hacia delante.
// No se apuesta nada: se guardan precios ejecutables para validar (o tumbar) el estudio de scripts/comite/pago_anticipado/
// (ciego +9,4 % por unidad, n 305, z 2,9, pero con fotos de cierre de Betfair y solo 1,5 temporadas).
//
// La jugada: back al equipo en Bet365 antes del partido y lay del mismo equipo en el exchange (Smarkets, 2 % de comisión)
// SOLO cuando la pérdida cualificante es ≤ 2 %. Si el equipo llega a ir 2 goles arriba y no gana, cobran las dos patas.
//
// Fuentes (todas gratis y legales; a Bet365 NO se le hace scraping):
//   · cuotas B365 (y máx./media) del fixtures.csv de football-data.co.uk (se actualiza unas veces por semana; se guarda la
//     hora del fichero, Last-Modified, porque la cuota de Bet365 puede tener días cuando se compara con el lay de ahora);
//   · lay de Smarkets (API pública): mejor puja del 1X2 (contratos home/away) y su importe, cruce estricto de nombres (encaja);
//   · goles con minuto de ESPN (scoreboard → details; si faltan goles, summary → keyEvents) para liquidar.
// Las ligas son las de football-data donde Bet365 suele dar la promo. La cobertura real hay que comprobarla en bet365.es.
//
// Uso: node src/pago-anticipado.mjs <dir registro> auto|foto|liquidar|evaluar|prueba|siguiente
//   auto       liquida y, si estamos en una ventana (mañana / 1 h antes de los partidos principales) aún sin foto, la hace
//   foto       foto ahora (y liquida)            prueba    foto sin guardar nada (imprime)
//   liquidar   solo resultados                  evaluar   informe (solo n hasta 150 candidatos liquidados)
//   siguiente  segundos hasta la próxima ventana (para el relevo del workflow)
// Estructura de <dir>:
//   fotos/AAAA-MM-DD.jsonl   una línea por partido × lado (H/A) en cada foto
//   partidos.json            {clave: {div, inicio, local, visitante, sm, cand: {H?, A?}}}   cand = 1.ª foto con QL ≥ −2 %
//   resultados.json          {clave: {estado: 'final'|'nulo', marcador, goles, dos_arriba: {H, A}, espn}}
//   hoy.json                 candidatos de la última foto (lo lee el resumen de la mañana: línea «📝 en papel»)
//   estado.json              ventanas ya hechas         evaluacion.json   último informe
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './gratis/modelo-empates.mjs';
import { encaja } from './cierre-smarkets.mjs';
import { unoXdosProximos, COMISION_SMARKETS } from './smarkets.mjs';
import { DIV_ESPN } from './liquidador.mjs';
import { inicioFd, diaMadrid } from './registro.mjs';
import { promoModelo } from './promo-modelo.mjs';

export const FIXTURES = 'https://www.football-data.co.uk/fixtures.csv';
export const FIXTURES_MUNDO = 'https://www.football-data.co.uk/new_league_fixtures.csv';
/** Ligas de fuera de la muestra (ligas_mundo.py): misma 3.ª regla, promo solo con el 1X2. Se apuntan en `cand4`, con su propio examen. País del fichero → [código, ESPN, nombre]. */
export const MUNDO = { Argentina: ['ARG', 'arg.1', 'Liga Profesional (Argentina)'], Austria: ['AUT', 'aut.1', 'Bundesliga (Austria)'], Brazil: ['BRA', 'bra.1', 'Brasileirão'], China: ['CHN', 'chn.1', 'Super League (China)'],
  Denmark: ['DNK', 'den.1', 'Superliga (Dinamarca)'], Finland: ['FIN', 'fin.1', 'Veikkausliiga'], Ireland: ['IRL', 'irl.1', 'Premier Division (Irlanda)'], Japan: ['JPN', 'jpn.1', 'J1 League'], Mexico: ['MEX', 'mex.1', 'Liga MX'],
  Norway: ['NOR', 'nor.1', 'Eliteserien'], Poland: ['POL', 'pol.1', 'Ekstraklasa'], Romania: ['ROU', 'rou.1', 'Superliga (Rumanía)'], Sweden: ['SWE', 'swe.1', 'Allsvenskan'], Switzerland: ['SWZ', 'sui.1', 'Super League (Suiza)'], USA: ['USA', 'usa.1', 'MLS'] };
const ESPN_MUNDO = Object.fromEntries(Object.values(MUNDO).map(([c, e]) => [c, e]));
export function filasMundo(fixtures, { eventos = [], ahora = Date.now(), horas = 100, fdModificado = null } = {}) {
  const fx = fixtures.filter((f) => MUNDO[f.Country]).map((f) => ({ ...f, Div: MUNDO[f.Country][0], HomeTeam: f.Home, AwayTeam: f.Away }));
  return filasFoto(fx, eventos, { ahora, horas, horas1: 0, fdModificado, ligas: Object.fromEntries(Object.values(MUNDO).map(([c, , n]) => [c, n])) })
    .map(({ sin_smarkets, candidato3, candidato2, candidato5, ...f }) => ({ ...f, candidato: false, candidato4: !!candidato3, ...(candidato2 ? { candidato6: true } : {}) }));   // cand6: la 2.ª regla (cubierta) en estas ligas
}
export const COMISION = COMISION_SMARKETS;   // 2 %
export const UMBRAL_QL = -0.02;               // candidato si la pérdida cualificante es ≥ −2 % del stake
export const N_INFORME = 150;                 // hasta entonces el evaluador solo da n
/** 2.ª regla, partido a partido (congelada el 23/12/2026; scripts/comite/pago_anticipado/partido_a_partido.py): comisión 5 %, cuota de Bet365 de < 24 h,
 *  valor esperado ≥ 1 % y pérdida normal ≤ +1 % (por encima suele ser una cuota desfasada). Se apunta aparte en `cand2`; no toca la 1.ª regla ni manda avisos. */
export const REGLA2 = { comision: 0.05, ev: 0.01, qlMax: 0.01, edad: 24 };
/** 2.ª regla con la comisión que Betfair publica para residentes en España (2 %). Todo lo demás igual; se apunta en `cand5` y se examina aparte (24/12/2026). */
export const REGLA5 = { ...REGLA2, comision: 0.02 };
const HORAS2 = 100;                           // la 2.ª regla mira hasta 4 días antes: días antes hay más ocasiones que al cierre
let _promo = null;
export function valorPartido(fx, lado, lay, edad = null) {
  const o = lado === 'H' ? 'A' : 'H', [b, x, v, mas, menos] = [`B365${lado}`, 'B365D', `B365${o}`, 'B365>2.5', 'B365<2.5'].map((k) => num(fx[k]));
  const con = mas > 1 && menos > 1;
  if (!(b > 1 && x > 1 && v > 1 && (con || ESPN_MUNDO[fx.Div]))) return {};
  const p = (_promo ||= promoModelo())(b, x, v, con ? mas : 0, menos, lado === 'H'), m = lay ? matched(b, lay, REGLA2.comision) : null;
  if (!m) return { p_promo: r4(p) };
  const ev = r4(m.ql + p * b);
  const pasa = (q, e) => e >= REGLA2.ev && q <= REGLA2.qlMax && edad != null && edad < REGLA2.edad, q2 = matched(b, lay, REGLA5.comision).ql, e2 = r4(q2 + p * b);
  return { p_promo: r4(p), ql5: m.ql, ev5: ev, candidato2: pasa(m.ql, ev), ql2: q2, ev2: e2, candidato5: pasa(q2, e2) };
}
/** 3.ª regla, SIN cubrir (congelada el 23/12/2026; scripts/comite/pago_anticipado/sin_cubrir.py): la cuota de Bet365 ya es casi la justa y la oferta la hace ganadora.
 *  Justa = 1X2 de Betfair de la misma descarga, sin margen (método de potencia), solo si 1/cuota suma entre 0,995 y 1,03. EV = cuota·(justa + promo) − 1 ≥ 1 %, cuota ≤ 12, cuotas de < 24 h.
 *  Se apunta en `cand3`. Vara del examen: EV con la justa del cierre (BFEC* de football-data). Sin avisos. */
export const REGLA3 = { ev: 0.01, cuotaMax: 12, suma: [0.995, 1.03], edad: 24 };
export function justaPotencia(cuotas) {
  const q = cuotas.map((c) => 1 / c), s = q.reduce((a, b) => a + b, 0);
  if (!cuotas.every((c) => c > 1) || s < REGLA3.suma[0] || s > REGLA3.suma[1]) return null;
  let lo = 0.5, hi = 2; for (let i = 0; i < 45; i++) { const m = (lo + hi) / 2; if (q.reduce((a, b) => a + b ** m, 0) > 1) lo = m; else hi = m; }
  return q[0] ** ((lo + hi) / 2);
}
export function valorSolo(fx, lado, promo, edad = null) {
  const o = lado === 'H' ? 'A' : 'H', b = num(fx[`B365${lado}`]), j = justaPotencia([`BFE${lado}`, 'BFED', `BFE${o}`].map((k) => num(fx[k]) || 0));
  if (!(b > 1) || j == null || !(promo > 0)) return {};
  const ev = r4(b * (j + promo) - 1);
  return { justa: r4(j), ev3: ev, cuota_min3: Math.ceil(100 * (1 + REGLA3.ev) / (j + promo)) / 100, candidato3: ev >= REGLA3.ev && b <= REGLA3.cuotaMax && edad != null && edad < REGLA3.edad };
}
/** Ligas de football-data en las que Bet365 suele ofrecer «2 goles de ventaja» (comprobar en bet365.es). */
export const LIGAS = { E0: 'Premier League', E1: 'Championship', E2: 'League One', E3: 'League Two', SC0: 'Premiership (Escocia)',
  D1: 'Bundesliga', D2: '2. Bundesliga', I1: 'Serie A', I2: 'Serie B', SP1: 'LaLiga', SP2: 'LaLiga 2', F1: 'Ligue 1', F2: 'Ligue 2',
  N1: 'Eredivisie', B1: 'Pro League (Bélgica)', P1: 'Primeira Liga', T1: 'Süper Lig', G1: 'Super League (Grecia)' };
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const r4 = (x) => Math.round(x * 1e4) / 1e4, r2 = (x) => Math.round(x * 100) / 100;
const num = (x) => { const v = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
const cargar = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const guardarJ = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(f + '.tmp', f); };

// ------------------------------------------------------------------ matched betting (puro)
/** Back de 1 € a `b` en Bet365 + lay ajustado a `l` en el exchange (comisión c). Stake del lay, pérdida cualificante
 *  (igual gane o pierda el equipo) y lo que se cobra si salta la promo y el equipo no gana. */
export function matched(b, l, c = COMISION) {
  if (!(b > 1 && l > 1)) return null;
  const ls = b / (l - c);
  const ql = (b - 1) - ls * (l - 1);              // = −1 + ls·(1 − c) = b(1−c)/(l−c) − 1
  return { lay_stake: r4(ls), riesgo_lay: r4(ls * (l - 1)), ql: r4(ql), si_promo: r4(b - 1 + ls * (1 - c)) };
}
/** P/L por unidad de la jugada back+lay y del back solo, con el resultado del partido. */
export function pnl({ b365, lay }, { gana, dos_arriba }, c = COMISION) {
  const ls = b365 / (lay - c);
  const mb = gana ? b365 - 1 - ls * (lay - 1) : dos_arriba ? b365 - 1 + ls * (1 - c) : -1 + ls * (1 - c);
  return { matched: r4(mb), back: gana || dos_arriba ? r4(b365 - 1) : -1 };
}

// ------------------------------------------------------------------ foto (puro)
/** Filas de una foto: partidos de las ligas con inicio en (ahora, ahora + horas] × lados H/A, cruzados con Smarkets. */
export function filasFoto(fixtures, eventos, { ahora = Date.now(), horas = 36, horas1 = horas, fdModificado = null, ligas = LIGAS } = {}) {   // horas1: hasta cuándo vale la 1.ª regla
  const out = [], t = new Date(ahora).toISOString().slice(0, 19) + 'Z';
  const edad = fdModificado ? r2((ahora - Date.parse(fdModificado)) / 3600e3) : null;
  for (const fx of fixtures) {
    if (!ligas[fx.Div]) continue;
    const ini = inicioFd(fx.Date, fx.Time), ti = Date.parse(ini);
    if (!(ti > ahora) || ti - ahora > horas * 3600e3) continue;
    // cruce estricto: los dos nombres encajan, empieza a ≤ 3 h y ningún otro evento encaja igual de bien
    const sc = eventos.map((e) => [e, Math.abs(Date.parse(e.commence_time) - ti) <= 3 * 3600e3 ? Math.min(encaja(fx.HomeTeam, e.home_team), encaja(fx.AwayTeam, e.away_team)) : 0])
      .filter(([, s]) => s >= 0.5).sort((a, b) => b[1] - a[1]);
    const ev = sc.length && !(sc[1] && sc[1][1] === sc[0][1]) ? sc[0][0] : null;
    const base = { t, fd_modificado: fdModificado, fd_edad_h: edad, div: fx.Div, liga: ligas[fx.Div], fecha: ini.slice(0, 10), hora_uk: fx.Time || '',
      inicio: ini, local: fx.HomeTeam, visitante: fx.AwayTeam, ...(ev ? { sm_evento: ev.id, sm_local: ev.home_team, sm_visitante: ev.away_team } : { sin_smarkets: sc.length ? 'ambiguo' : 'no encontrado' }) };
    for (const lado of ['H', 'A']) {
      const b365 = num(fx[`B365${lado}`]); if (!(b365 > 1)) continue;
      const x = ev?.sm?.[lado];
      const lay = x?.lay > 0 ? r2(1 / x.lay) : null, back_sm = x?.back > 0 ? r2(1 / x.back) : null;
      const m = lay ? matched(b365, lay) : null;
      const v2 = valorPartido(fx, lado, lay, edad);
      out.push({ ...base, lado, equipo: lado === 'H' ? fx.HomeTeam : fx.AwayTeam, b365, max: num(fx[`Max${lado}`]), avg: num(fx[`Avg${lado}`]),
        bfe_fd: num(fx[`BFE${lado}`]), lay, vl: x?.vl ?? null, back_sm, ...(m || {}), candidato: !!m && m.ql >= UMBRAL_QL && ti - ahora <= horas1 * 3600e3, ...v2, ...valorSolo(fx, lado, v2.p_promo, edad) });
    }
  }
  return out;
}
export const clave = (f) => `${f.div}|${f.fecha}|${f.local}|${f.visitante}`;
/** Apunta la foto en partidos.json: el candidato de cada lado es la PRIMERA foto con QL ≥ −2 % (cuando se habría apostado). */
export function anotarFoto(partidos, filas) {
  let nuevos = 0;
  for (const f of filas) {
    const k = clave(f), p = (partidos[k] ||= { div: f.div, inicio: f.inicio, local: f.local, visitante: f.visitante, cand: {} });
    p.inicio = f.inicio; if (f.sm_evento) p.sm = { ev: f.sm_evento, local: f.sm_local, visitante: f.sm_visitante };
    p.fotos = (p.fotos || 0) + (f.lado === 'H' ? 1 : 0);
    if (f.candidato && !p.cand[f.lado]) { p.cand[f.lado] = f; nuevos++; }
    if (f.candidato2 && !p.cand2?.[f.lado]) (p.cand2 ||= {})[f.lado] = f;
    if (f.candidato3 && !p.cand3?.[f.lado]) (p.cand3 ||= {})[f.lado] = f;
    if (f.candidato4 && !p.cand4?.[f.lado]) (p.cand4 ||= {})[f.lado] = f;
    if (f.candidato5 && !p.cand5?.[f.lado]) (p.cand5 ||= {})[f.lado] = f;
    if (f.candidato6 && !p.cand6?.[f.lado]) (p.cand6 ||= {})[f.lado] = f;
  }
  return nuevos;
}

// ------------------------------------------------------------------ ventanas (mañana y 1 h antes de los partidos principales)
/** Ventanas de un día UTC: mañana 06:15-09:30 (antes del resumen de las ~08:30 España); previa 1 h antes de los partidos
 *  principales: lun-vie 18:30-20:00 (partidos de 19:30-21:00 UTC), sáb-dom 14:00-15:30 (15:00 en Inglaterra, 16:15 en España). */
export function ventanasDia(dia) {
  const d0 = Date.parse(`${dia}T00:00:00Z`), finde = [0, 6].includes(new Date(d0).getUTCDay()), h = (x) => d0 + x * 3600e3;
  return [{ nombre: 'manana', dia, inicio: h(6.25), fin: h(9.5) }, { nombre: 'previa', dia, inicio: finde ? h(14) : h(18.5), fin: finde ? h(15.5) : h(20) }];
}
export function ventanaActual(ahora = Date.now()) {
  return ventanasDia(new Date(ahora).toISOString().slice(0, 10)).find((v) => ahora >= v.inicio && ahora < v.fin) || null;
}
/** Próxima ventana que aún no está hecha (la actual si no tiene foto). */
export function siguienteVentana(ahora = Date.now(), hechas = {}) {
  for (let k = 0; k < 3; k++) {
    const dia = new Date(ahora + k * 86400e3).toISOString().slice(0, 10);
    for (const v of ventanasDia(dia)) if (v.fin > ahora && !hechas[`${v.dia}/${v.nombre}`]) return v;
  }
  return null;
}

// ------------------------------------------------------------------ liquidación con ESPN (puro + red)
/** Cronología de goles de un evento ESPN (scoreboard: details; summary: keyEvents) → [{seg, min, lado: 'l'|'v'}] ordenada. */
export function golesEspn(lista, idLocal) {
  return (lista || []).filter((d) => d.scoringPlay && d.team?.id != null)
    .map((d) => ({ seg: num(d.clock?.value) ?? 0, min: d.clock?.displayValue || null, lado: String(d.team.id) === String(idLocal) ? 'l' : 'v' }))
    .sort((a, b) => a.seg - b.seg);
}
/** ¿Llegó cada equipo a ir 2 goles arriba? → {H: minuto|null, A: minuto|null} (minuto del gol que da la ventaja de 2). */
export function dosArriba(goles) {
  let l = 0, v = 0; const out = { H: null, A: null };
  for (const g of goles) {
    if (g.lado === 'l') l++; else v++;
    if (l - v >= 2 && out.H == null) out.H = g.min || String(Math.round(g.seg / 60)); if (v - l >= 2 && out.A == null) out.A = g.min || String(Math.round(g.seg / 60));
  }
  return out;
}
/** Evento ESPN del partido: los dos nombres encajan (estricto) y no hay empate con otro evento. */
export function eventoEspn(evs, local, visitante) {
  const sc = evs.map((ev) => {
    const c = ev.competitions?.[0], h = c?.competitors?.find((x) => x.homeAway === 'home'), a = c?.competitors?.find((x) => x.homeAway === 'away');
    if (!h || !a) return [ev, 0];
    const s = (n, t) => Math.max(encaja(n, t.team?.displayName || ''), encaja(n, t.team?.shortDisplayName || ''), encaja(n, t.team?.name || ''));
    return [ev, Math.min(s(local, h), s(visitante, a))];
  }).filter(([, s]) => s >= 0.5).sort((a, b) => b[1] - a[1]);
  return sc.length && !(sc[1] && sc[1][1] === sc[0][1] && sc[1][0].id !== sc[0][0].id) ? sc[0][0] : null;
}
async function jget(fetchFn, url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' }, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status < 500 && r.status !== 429) return null; }
    catch {}
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  return null;
}
/** Resultado de un partido con ESPN o null si aún no está. */
export async function resultadoEspn(p, { fetchFn = globalThis.fetch, ahora = Date.now() } = {}) {
  const liga = DIV_ESPN[p.div] || ESPN_MUNDO[p.div]; if (!liga) return null;
  const t = Date.parse(p.inicio), ymd = (x) => new Date(x).toISOString().slice(0, 10).replace(/-/g, '');
  const evs = [];
  for (const d of [t - 86400e3, t, t + 86400e3]) evs.push(...((await jget(fetchFn, `${ESPN}/${liga}/scoreboard?dates=${ymd(d)}`))?.events || []));
  const vistos = new Set(), unicos = evs.filter((e) => !vistos.has(e.id) && vistos.add(e.id));
  const ev = eventoEspn(unicos, p.local, p.visitante);
  if (!ev) return ahora - t > 6 * 86400e3 ? { estado: 'nulo', motivo: 'no está en ESPN' } : null;
  const c = ev.competitions[0], st = c.status?.type || ev.status?.type || {};
  if (/postpone|cancel|abandon|suspend/i.test(st.name || st.description || '')) return ahora - t > 3 * 86400e3 ? { estado: 'nulo', motivo: st.description || st.name, espn: ev.id } : null;
  if (!st.completed) return null;
  const h = c.competitors.find((x) => x.homeAway === 'home'), a = c.competitors.find((x) => x.homeAway === 'away');
  const marcador = [num(h.score), num(a.score)];
  let goles = golesEspn(c.details, h.team?.id), fuente = 'scoreboard';
  if (goles.length !== marcador[0] + marcador[1]) {
    const s = await jget(fetchFn, `${ESPN}/${liga}/summary?event=${ev.id}`);
    const g2 = golesEspn(s?.keyEvents, h.team?.id); if (g2.length === marcador[0] + marcador[1]) { goles = g2; fuente = 'summary'; }
  }
  const completo = goles.length === marcador[0] + marcador[1];
  if (!completo && ahora - t < 3 * 86400e3) return null;   // se reintenta: ESPN a veces completa los goles tarde
  return { estado: completo ? 'final' : 'nulo', ...(completo ? {} : { motivo: 'goles incompletos en ESPN' }), marcador, goles: goles.map((g) => [g.min, g.lado]),
    dos_arriba: dosArriba(goles), espn: ev.id, nombres_espn: [h.team?.displayName, a.team?.displayName], fuente };
}
const conCand = (p) => !!(p.cand?.H || p.cand?.A || p.cand2?.H || p.cand2?.A || p.cand3?.H || p.cand3?.A || p.cand4?.H || p.cand4?.A || p.cand5?.H || p.cand5?.A || p.cand6?.H || p.cand6?.A);
async function liquidar(dir, { fetchFn = globalThis.fetch, ahora = Date.now(), log = console.log } = {}) {
  const partidos = cargar(path.join(dir, 'partidos.json'), {}), res = cargar(path.join(dir, 'resultados.json'), {});
  // solo hace falta el resultado de los partidos con algún candidato (y de paso se limpia el resto)
  const pend = Object.entries(partidos).filter(([k, p]) => conCand(p) && !res[k] && ahora - Date.parse(p.inicio) > 150 * 60e3);
  let n = 0;
  for (const [k, p] of pend) { const r = await resultadoEspn(p, { fetchFn, ahora }); if (r) { res[k] = { ...r, t: new Date(ahora).toISOString() }; n++; } }
  for (const [k, p] of Object.entries(partidos)) if (!conCand(p) && ahora - Date.parse(p.inicio) > 86400e3) delete partidos[k];
  guardarJ(path.join(dir, 'resultados.json'), res); guardarJ(path.join(dir, 'partidos.json'), partidos);
  log(`liquidación: ${n} nuevos · ${pend.length - n} pendientes · ${Object.keys(res).length} en total`);
  return n;
}

// ------------------------------------------------------------------ evaluador (puro)
export function evaluar(partidos, res, { minimo = N_INFORME, campo = 'cand', comision = COMISION } = {}) {
  const xs = [];
  for (const [k, p] of Object.entries(partidos)) for (const lado of ['H', 'A']) {
    const c = p[campo]?.[lado], r = res[k]; if (!c || r?.estado !== 'final') continue;
    const gana = lado === 'H' ? r.marcador[0] > r.marcador[1] : r.marcador[1] > r.marcador[0], dos = r.dos_arriba[lado] != null;
    xs.push({ ql: campo === 'cand2' ? c.ql5 : campo === 'cand5' ? c.ql2 : /^cand[34]$/.test(campo) ? c.ev3 : c.ql, gana, dos, ...(/^cand[34]$/.test(campo) ? { matched: 0, back: gana || dos ? r4(c.b365 - 1) : -1 } : pnl(c, { gana, dos_arriba: dos }, comision)) });
  }
  const pendientes = Object.entries(partidos).reduce((s, [k, p]) => s + (res[k] ? 0 : (p[campo]?.H ? 1 : 0) + (p[campo]?.A ? 1 : 0)), 0);
  const n = xs.length; if (n < minimo) return { n, pendientes, minimo };
  const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const z = (a) => { const m = media(a), sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); return sd > 0 ? r2(m / (sd / Math.sqrt(a.length))) : null; };
  const mb = xs.map((x) => x.matched), bk = xs.map((x) => x.back);
  return { n, pendientes, dispara: r4(media(xs.map((x) => +x.dos))), dispara_no_gana: r4(media(xs.map((x) => +(x.dos && !x.gana)))), ql_media: r4(media(xs.map((x) => x.ql))),
    roi_matched: r4(media(mb)), z_matched: z(mb), roi_back: r4(media(bk)), z_back: z(bk) };
}
export function textoEvaluacion(e) {
  if (e.roi_matched == null) return `2UP + lay en papel: ${e.n} candidatos liquidados (${e.pendientes} pendientes). El informe sale a partir de ${e.minimo}.`;
  const p = (x) => `${(100 * x).toFixed(1)} %`;
  return `2UP + lay en papel: n ${e.n} (${e.pendientes} pendientes) · va 2 arriba ${p(e.dispara)} (y no gana ${p(e.dispara_no_gana)}) · QL media ${p(e.ql_media)}\n` +
    `  back + lay: ROI ${p(e.roi_matched)} por unidad (z ${e.z_matched}) · solo back: ${p(e.roi_back)} (z ${e.z_back})`;
}

// ------------------------------------------------------------------ resumen de la mañana (puro)
/** Candidatos de hoy (día de España) que aún no han empezado, de hoy.json. */
export function candidatosHoy(hoy, ahora = new Date()) {
  const d = diaMadrid(ahora);
  return (hoy?.candidatos || []).filter((c) => diaMadrid(c.inicio) === d && Date.parse(c.inicio) > ahora.getTime());
}
/** Línea del resumen (vacía si no hay candidatos). No es una apuesta: no suma al total ni entra en el libro de picks. */
export function lineaResumen(cands) {
  if (!cands?.length) return '';
  const c2 = (x) => Number(x).toFixed(2).replace('.', ','), pc = (x) => `${(100 * x).toFixed(1).replace('.', ',')} %`;
  const xs = cands.slice(0, 6).map((c) => `${c.equipo} (${c.local} – ${c.visitante}): B365 ${c2(c.b365)} · lay ${c2(c.lay)} · QL ${pc(c.ql)}`);
  return `📝 en papel (2 goles de ventaja Bet365 + lay): ${cands.length} hoy — ${xs.join('; ')}${cands.length > 6 ? '…' : ''}. Solo se registra; no se apuesta ni cuenta en el balance.`;
}

// ------------------------------------------------------------------ red
async function descargarFixtures(fetchFn = globalThis.fetch, url = FIXTURES) {
  const r = await fetchFn(url, { headers: { 'user-agent': 'research-client/1.0' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url.split('/').pop()}: HTTP ${r.status}`);
  const lm = r.headers?.get?.('last-modified');
  return { fixtures: parseCsv(await r.text()), modificado: lm ? new Date(lm).toISOString() : null };
}
/** `extra`: foto fuera de ventana porque football-data acaba de cambiar las cuotas; solo cuenta para la 2.ª regla (la 1.ª sigue con sus dos ventanas y 36 h). */
async function foto(dir, { guardar = true, extra = false, vista = null, vistaMundo = null, ahora = Date.now(), log = console.log, fetchFn = globalThis.fetch } = {}) {
  const { fixtures, modificado } = await descargarFixtures(fetchFn);
  const mundo = await descargarFixtures(fetchFn, FIXTURES_MUNDO).catch((e) => { log(e.message); return { fixtures: [], modificado: null }; });
  const cambio = (m, v) => !!m && m !== v;
  if (extra && !cambio(modificado, vista) && !cambio(mundo.modificado, vistaMundo)) { log('cuotas de football-data sin cambios'); return { modificado, mundo: mundo.modificado, filas: null }; }
  const fx = fixtures.filter((f) => LIGAS[f.Div] && (() => { const t = Date.parse(inicioFd(f.Date, f.Time)); return t > ahora && t - ahora <= HORAS2 * 3600e3; })());
  const fxm = mundo.fixtures.filter((f) => MUNDO[f.Country] && (() => { const t = Date.parse(inicioFd(f.Date, f.Time)); return t > ahora && t - ahora <= HORAS2 * 3600e3; })()).map((f) => ({ HomeTeam: f.Home, AwayTeam: f.Away }));
  log(`fixtures.csv: ${fixtures.length} filas · modificado ${modificado} · ${fx.length} partidos de las ligas en ${HORAS2} h`);
  const evs = fx.length + fxm.length ? await unoXdosProximos({ fetchFn, horas: HORAS2 + 4, ahora, log,
    interesa: (e) => { const [a, b] = String(e.name).split(/\s+vs\.?\s+/i); return [...fx, ...fxm].some((f) => encaja(f.HomeTeam, a) >= 0.5 && encaja(f.AwayTeam, b) >= 0.5); } }) : [];
  const filas = filasFoto(fixtures, evs, { ahora, horas: HORAS2, horas1: extra ? 0 : 36, fdModificado: modificado });
  const fm = filasMundo(mundo.fixtures, { eventos: evs, ahora, horas: HORAS2, fdModificado: mundo.modificado }); log(`otras ligas: ${fm.length / 2 | 0} partidos en ${HORAS2} h · modificado ${mundo.modificado} · 3.ª regla ${fm.filter((f) => f.candidato4).length}`);
  const conLay = filas.filter((f) => f.lay).length, cands = filas.filter((f) => f.candidato);
  log(`foto: ${filas.length / 2 | 0} partidos · ${filas.length} lados · con lay ${conLay} · candidatos (QL ≥ ${100 * UMBRAL_QL} %) ${cands.length} · 2.ª regla ${filas.filter((f) => f.candidato2).length} · 3.ª ${filas.filter((f) => f.candidato3).length}`);
  for (const f of filas.filter((x) => !x.sm_evento && x.lado === 'H')) log(`  sin Smarkets (${f.sin_smarkets}): ${f.div} ${f.local} – ${f.visitante}`);
  for (const f of [...filas].sort((a, b) => (b.ql ?? -9) - (a.ql ?? -9)).slice(0, 12))
    log(`  ${f.candidato ? '✔' : ' '} ${f.div.padEnd(3)} ${f.fecha} ${f.hora_uk} ${`${f.local} – ${f.visitante}`.slice(0, 38).padEnd(38)} ${f.lado} B365 ${f.b365} · lay ${f.lay ?? '—'} (${f.vl ?? '—'} €) · QL ${f.ql != null ? (100 * f.ql).toFixed(2) + ' %' : '—'}`);
  if (filas[0]) log('fila de muestra:', JSON.stringify(cands[0] || filas.find((f) => f.lay) || filas[0]));
  if (!guardar) return { modificado, mundo: mundo.modificado, filas };
  const dia = new Date(ahora).toISOString().slice(0, 10), f = path.join(dir, 'fotos', `${dia}.jsonl`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  filas.push(...fm);
  if (filas.length) fs.appendFileSync(f, filas.map((x) => JSON.stringify(x)).join('\n') + '\n');
  const partidos = cargar(path.join(dir, 'partidos.json'), {}); const n = anotarFoto(partidos, filas);
  guardarJ(path.join(dir, 'partidos.json'), partidos);
  if (!extra) guardarJ(path.join(dir, 'hoy.json'), { t: new Date(ahora).toISOString(), fd_modificado: modificado, candidatos: cands.map((c) => ({ div: c.div, liga: c.liga, inicio: c.inicio,
    local: c.local, visitante: c.visitante, lado: c.lado, equipo: c.equipo, b365: c.b365, lay: c.lay, vl: c.vl, ql: c.ql })) });
  log(`candidatos nuevos apuntados: ${n}`);
  return { modificado, mundo: mundo.modificado, filas };
}

async function main() {
  const [dir = 'reg', modo = 'auto'] = process.argv.slice(2), ahora = Date.now();
  const est = cargar(path.join(dir, 'estado.json'), { hechas: {} });
  if (modo === 'siguiente') { const v = siguienteVentana(ahora, est.hechas); console.log(v ? Math.max(0, Math.round((v.inicio - ahora) / 1000)) : 21600); return; }
  if (modo === 'prueba') { await foto(dir, { guardar: false }); return; }
  fs.mkdirSync(dir, { recursive: true });
  if (modo !== 'evaluar') {
    try { await liquidar(dir); } catch (e) { console.log(`liquidación: ${e.message}`); }
    const v = ventanaActual(ahora);
    if (modo === 'foto' || (modo === 'auto' && v && !est.hechas[`${v.dia}/${v.nombre}`])) {
      const x = await foto(dir); est.fd_modificado = x.modificado; est.fd_mundo = x.mundo;
      if (v) est.hechas[`${v.dia}/${v.nombre}`] = new Date(ahora).toISOString();
      for (const k of Object.keys(est.hechas)) if (ahora - Date.parse(k.slice(0, 10)) > 10 * 86400e3) delete est.hechas[k];
      guardarJ(path.join(dir, 'estado.json'), est);
    } else if (modo === 'auto') {
      const x = await foto(dir, { extra: true, vista: est.fd_modificado, vistaMundo: est.fd_mundo });
      if (x.filas) { est.fd_modificado = x.modificado; est.fd_mundo = x.mundo; guardarJ(path.join(dir, 'estado.json'), est); }
    } else console.log(`sin foto: ${v ? `ventana ${v.nombre} ya hecha` : 'fuera de ventana'}`);
  }
  const e = evaluar(cargar(path.join(dir, 'partidos.json'), {}), cargar(path.join(dir, 'resultados.json'), {}));
  guardarJ(path.join(dir, 'evaluacion.json'), { t: new Date(ahora).toISOString(), ...e });
  console.log(textoEvaluacion(e));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
