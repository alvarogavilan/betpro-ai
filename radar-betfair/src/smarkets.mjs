// Precio de mercado en directo de Smarkets (exchange con API pública, sin clave ni cuenta): «First half over/under 2.5»
// → Over. Sirve para (1) decir en el aviso a cuánto paga ahora un exchange y (2) guardar ese precio en el libro y medir,
// con datos que lleguen de aquí en adelante, en cuántos avisos se puede apostar a la cuota mínima. NO filtra avisos:
// eso solo se hará si los datos nuevos lo justifican a ciegas.
import { parecido } from './liquidador.mjs';

export const SM = 'https://api.smarkets.com/v3';
export const COMISION_SMARKETS = 0.02;
const CAB = { 'user-agent': 'Mozilla/5.0 (research-client)', accept: 'application/json' };
async function j(fetchFn, u) { const r = await fetchFn(SM + u, { headers: CAB, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`Smarkets ${r.status}`); return r.json(); }
/** Precio de Smarkets (centésimas de %) → cuota decimal. */
export const cuotaDe = (precio) => Math.round(10000 / precio * 100) / 100;
/** Evento en directo de Smarkets que encaja con local/visitante (los dos nombres parecidos), o null. */
export function buscarSm(evs, local, visitante) {
  let mejor = null, pm = 0;
  for (const e of evs) {
    const [a, b] = String(e.name || '').split(/\s+vs\.?\s+/i); if (!b) continue;
    const s = Math.min(parecido(local, a), parecido(visitante, b)); if (s > pm) { pm = s; mejor = e; }
  }
  return pm >= 0.5 ? mejor : null;
}
/** {cuota, cuotaNeta, importe} del Over 2,5 de la 1ª parte para un partido en directo, o null si no está o no hay oferta. */
export async function over25Primera(local, visitante, fetchFn = globalThis.fetch, eventos = null) {
  const evs = eventos || (await j(fetchFn, '/events/?type=football_match&state=live&limit=200')).events || [];
  const ev = buscarSm(evs, local, visitante); if (!ev) return null;
  const mk = ((await j(fetchFn, `/events/${ev.id}/markets/`)).markets || []).find((m) => /^first half over\/under 2\.5$/i.test(m.name));
  if (!mk) return { evento: ev.name, sinMercado: true };
  const cs = (await j(fetchFn, `/markets/${mk.id}/contracts/`)).contracts || [];
  const over = cs.find((c) => c.slug === 'over'), under = cs.find((c) => c.slug === 'under'); if (!over) return null;
  const Q = await j(fetchFn, `/markets/${mk.id}/quotes/`);
  const oferta = (c) => ((Q[c?.id] || {}).offers || []).slice().sort((a, b) => a.price - b.price)[0];   // para apostar a favor: la oferta más barata
  const neta = (c) => Math.round((1 + (c - 1) * (1 - COMISION_SMARKETS)) * 100) / 100;
  const of = oferta(over), ou = under ? oferta(under) : null;
  // «Menos de 2,5» se guarda también: sirve para medir en papel si el mercado sobrevalora el 3.er gol en estos avisos
  const menos = ou ? { cuotaMenos: cuotaDe(ou.price), cuotaMenosNeta: neta(cuotaDe(ou.price)) } : {};
  if (!of) return { evento: ev.name, sinOferta: true, ...menos };
  const cuota = cuotaDe(of.price);
  return { evento: ev.name, cuota, cuotaNeta: neta(cuota), importe: Math.round(of.quantity / 10000), ...menos };
}

// ---------------------------------------------------------------- 1X2 antes del partido (referencia gratis sin clave)
// Para el especialista de valor sin clave de The Odds API: precio «justo» del exchange (punto medio entre el mejor back y
// el mejor lay de local, empate y visitante, normalizado a 100 %). Ritmo: 1 petición por segundo; un 429 se espera de
// verdad (30 s, 60 s…) y un 403/404 no se insiste ni se esquiva.
const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
const trozos = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(a.slice(i, i + k)); return o; };
/** Cliente con ritmo de 1 petición/s y espera ante 429. Devuelve null si no hay respuesta útil. */
export function clienteSm(fetchFn = globalThis.fetch, { hueco = 1000, espera = (ms) => new Promise((r) => setTimeout(r, ms)), intentos = 3 } = {}) {
  let ultima = 0; const estado = { peticiones: 0, http: {} };
  const get = async (u) => {
    for (let i = 0; i < intentos; i++) {
      const w = ultima + hueco - Date.now(); if (w > 0) await espera(w); ultima = Date.now(); estado.peticiones++;
      try {
        const r = await fetchFn(SM + u, { headers: CAB, signal: AbortSignal.timeout(20000) });
        if (r.ok) return await r.json();
        estado.http[r.status] = (estado.http[r.status] || 0) + 1;
        if (r.status === 400 || r.status === 403 || r.status === 404) return null;
        if (r.status === 429) { await espera(30000 * (i + 1)); continue; }
      } catch { estado.http.red = (estado.http.red || 0) + 1; }
      await espera(1500 * (i + 1));
    }
    return null;
  };
  get.estado = estado; return get;
}
async function paginas(get, ruta, clave, max = 40) {
  const out = []; let url = ruta;
  for (let k = 0; k < max && url; k++) {
    const r = await get(url); if (!r?.[clave]) break;
    out.push(...r[clave]); url = r.pagination?.next_page ? ruta.split('?')[0] + r.pagination.next_page : null;
  }
  return out;
}
/** Mercado «Full-time result» (1X2) de una lista de mercados. */
export const es1x2 = (m) => /^(full[- ]?time result|match odds|1x2)$/i.test(String(m?.name || '').trim()) || m?.market_type?.name === 'WINNER_3_WAY';
/** Mejor back (oferta más barata) y mejor lay (puja más alta) en probabilidad 0-1, con su importe (quantity/10000). */
export function mejorLibro(q) {
  const of = (q?.offers || []).filter((x) => x.price > 1 && x.price < 9999).sort((a, b) => a.price - b.price)[0];
  const bi = (q?.bids || []).filter((x) => x.price > 1 && x.price < 9999).sort((a, b) => b.price - a.price)[0];
  return { back: of ? of.price / 10000 : null, lay: bi ? bi.price / 10000 : null, vb: of ? Math.round(of.quantity / 10000) : 0, vl: bi ? Math.round(bi.quantity / 10000) : 0 };
}
/** Eventos de Smarkets con 1X2 → formato común {id, home_team, away_team, commence_time, sm: {H, D, A}} (pura). */
export function eventos1x2(evs, mercados, contratos, cotizaciones) {
  const m1 = {}; for (const m of mercados) if (es1x2(m) && !m1[m.event_id]) m1[String(m.event_id)] = m;
  const porM = {}; for (const c of contratos) (porM[String(c.market_id)] ||= []).push(c);
  const out = [];
  for (const e of evs) {
    const m = m1[String(e.id)]; if (!m) continue;
    const cs = porM[String(m.id)] || [];
    const tipo = (c) => String(c.contract_type?.name || c.slug || '').toUpperCase();
    const H = cs.find((c) => tipo(c) === 'HOME'), D = cs.find((c) => tipo(c) === 'DRAW'), A = cs.find((c) => tipo(c) === 'AWAY');
    const [a, b] = String(e.name || '').split(/\s+vs\.?\s+/i);
    if (!H || !D || !A || !b) continue;
    out.push({ id: `sm-${e.id}`, home_team: H.name || a.trim(), away_team: A.name || b.trim(), commence_time: e.start_datetime, mercado: m.id,
      sm: { H: mejorLibro(cotizaciones[H.id]), D: mejorLibro(cotizaciones[D.id]), A: mejorLibro(cotizaciones[A.id]) } });
  }
  return out;
}
/** Partidos de fútbol de Smarkets que empiezan en las próximas `horas` con su 1X2. `interesa(e)` filtra antes de pedir
 *  mercados (así solo se piden los partidos que están en fixtures.csv). */
export async function unoXdosProximos({ fetchFn = globalThis.fetch, horas = 48, ahora = Date.now(), interesa = () => true, log = console.log, get = null } = {}) {
  get ||= clienteSm(fetchFn);
  const evs = (await paginas(get, `/events/?type=football_match&state=upcoming&start_datetime_min=${iso(ahora)}&start_datetime_max=${iso(ahora + horas * 3600e3)}&sort=start_datetime,id&limit=50`, 'events'))
    .filter((e) => / vs\.? /i.test(e.name || '') && interesa(e));
  const ms = []; for (const g of trozos(evs.map((e) => e.id), 10)) ms.push(...await paginas(get, `/events/${g.join(',')}/markets/`, 'markets', 5));
  const mids = [...new Set(ms.filter(es1x2).map((m) => m.id))];
  const cs = [], qs = {};
  for (const g of trozos(mids, 40)) { cs.push(...await paginas(get, `/markets/${g.join(',')}/contracts/`, 'contracts', 5)); Object.assign(qs, (await get(`/markets/${g.join(',')}/quotes/`)) || {}); }
  const out = eventos1x2(evs, ms, cs, qs);
  log(`Smarkets 1X2: ${evs.length} partidos que interesan · ${out.length} con 1X2 · ${get.estado?.peticiones ?? '?'} peticiones ${JSON.stringify(get.estado?.http || {})}`);
  return out;
}
