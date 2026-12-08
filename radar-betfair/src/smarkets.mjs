// Precio de mercado en directo de Smarkets (exchange con API pública, sin clave ni cuenta): «First half over/under 2.5»
// → Over. Sirve para (1) decir en el aviso a cuánto paga ahora un exchange y (2) guardar ese precio en el libro y medir,
// con datos que lleguen de aquí en adelante, en cuántos avisos se puede apostar a la cuota mínima. NO filtra avisos:
// eso solo se hará si los datos nuevos lo justifican a ciegas.
import { parecido } from './liquidador.mjs';

export const SM = 'https://api.smarkets.com/v3';
export const COMISION_SMARKETS = 0.02;
const CAB = { 'user-agent': 'Mozilla/5.0 (betpro-avisos)', accept: 'application/json' };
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
