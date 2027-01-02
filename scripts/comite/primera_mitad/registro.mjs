// Solo papel, sin Telegram: primera parte EN DIRECTO en todas las ligas, también las pequeñas (Nueva Zelanda, Finlandia, Camboya…).
// Cada ~2 min, de los partidos entre el minuto 8 y el descanso: minuto, goles, remates (LiveScore, cuando los da) y el precio real de
// «Más/Menos» 0,5 · 1,5 · 2,5 de la 1.ª parte en Smarkets (API pública, sin cuenta). Al llegar el descanso guarda los goles de la 1.ª parte.
// Uso: node registro.mjs <carpeta> <minutos>     → <carpeta>/AAAA-MM-DD.jsonl (fila «v» = foto, fila «d» = descanso)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LS, nombreLS, minutoLS, JUVENIL } from '../../../radar-betfair/src/livescore.mjs';
import { clienteSm, buscarSm, cuotaDe } from '../../../radar-betfair/src/smarkets.mjs';

const CAB = { 'user-agent': 'Mozilla/5.0 (research-client)', accept: 'application/json' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** Remates de los dos equipos: [a puerta, fuera, bloqueados, córners, ocasiones xG] ×2, o null si LiveScore no los da. */
export function remates(s) {
  const x = [1, 2].map((k) => (s?.Stat || []).find((t) => t.Tnb === k)).map((t) => t && [t.Shon ?? null, t.Shof ?? null, t.Shbl ?? null, t.Cos ?? null, t.Xg ?? null]);
  return x[0] && x[1] && (x[0][0] != null || x[0][1] != null) ? x : null;
}
/** Partidos en la 1.ª parte desde el minuto 8 y los que están en el descanso. */
export function separar(d) {
  const vivos = [], descanso = [];
  for (const s of d?.Stages || []) for (const e of s.Events || []) {
    const l = e.T1?.[0]?.Nm, v = e.T2?.[0]?.Nm; if (!l || !v) continue;
    const b = { id: String(e.Eid), liga: nombreLS(s), l, v, g: [Number(e.Tr1 || 0), Number(e.Tr2 || 0)] };
    if (JUVENIL.test(`${b.liga} ${l} ${v}`)) continue;
    if (e.Eps === 'HT') descanso.push(b);
    else { const m = minutoLS(e.Eps); if (m != null && m >= 8 && m <= 45) vivos.push({ ...b, m }); }
  }
  return { vivos, descanso };
}
/** Mercados de goles de la 1.ª parte de un evento: {0.5: id, 1.5: id, 2.5: id} */
export function mercados1T(ms) {
  const o = {}; for (const m of ms || []) { const r = String(m.name).match(/^first half over\/under ([012]\.5)$/i); if (r) o[r[1]] = m.id; } return o;
}
/** Todos los mercados de un evento (la API los da por páginas). */
export async function mercadosEvento(get, id) {
  const ruta = `/events/${id}/markets/`, out = []; let url = ruta, algo = false;
  for (let k = 0; k < 8 && url; k++) { const r = await get(url); if (!r?.markets) break; algo = true; out.push(...r.markets); url = r.pagination?.next_page ? ruta + r.pagination.next_page : null; }
  return algo ? out : null;
}
/** Precio de un contrato: [mejor cuota a favor, euros disponibles, cuota en contra] */
export function precio(q) {
  const of = (q?.offers || []).slice().sort((a, b) => a.price - b.price)[0], bi = (q?.bids || []).slice().sort((a, b) => b.price - a.price)[0];
  return of || bi ? [of ? cuotaDe(of.price) : null, of ? Math.round(of.quantity / 10000) : 0, bi ? cuotaDe(bi.price) : null] : null;
}

export async function principal(dir, minutos, { f = globalThis.fetch, log = console.log, guardar = null, pausa = 120000, hueco = 1000 } = {}) {
  const ls = async (u) => { try { const r = await f(LS + u, { headers: CAB, signal: AbortSignal.timeout(25000) }); return r.ok ? await r.json() : null; } catch { return null; } };
  const get = clienteSm(f, { hueco }), estado = get.estado;
  const fin = Date.now() + minutos * 60000, vistos = new Set(), cerrados = new Set(), ev = {}, mk = {}, ct = {};
  let sm = [], tSm = 0, n = { fotos: 0, remates: 0, precio: 0, descansos: 0 }, ligas = new Set(), ultimo = Date.now();
  fs.mkdirSync(dir, { recursive: true });
  const anotar = (x) => fs.appendFileSync(path.join(dir, `${new Date().toISOString().slice(0, 10)}.jsonl`), JSON.stringify(x) + '\n');
  while (Date.now() < fin) {
    const t0 = Date.now(), d = await ls('/live/soccer/0?MD=1');
    if (d) {
      const { vivos, descanso } = separar(d);
      for (const x of descanso) if (vistos.has(x.id) && !cerrados.has(x.id)) { cerrados.add(x.id); n.descansos++; anotar({ k: 'd', t: Math.round(t0 / 1000), id: x.id, g: x.g }); }
      const st = {}; for (let i = 0; i < vivos.length; i += 6) await Promise.all(vivos.slice(i, i + 6).map(async (x) => { const s = await ls(`/statistics/soccer/${x.id}?MD=1`); st[x.id] = [remates(s), Math.round(Date.now() / 1000)]; }));
      if (vivos.length && Date.now() - tSm > 8 * 60000) { const r = (await get('/events/?type=football_match&state=live&limit=200'))?.events; if (r) { sm = r; tSm = Date.now(); } }
      for (const x of vivos) if (!ev[x.id] && x.g[0] + x.g[1] <= 2) { const e = buscarSm(sm, x.l, x.v); if (e) ev[x.id] = { id: String(e.id), n: e.name }; }
      const con = vivos.filter((x) => ev[x.id] && x.g[0] + x.g[1] <= 2);
      for (const x of con) if (!mk[x.id]) { const r = await mercadosEvento(get, ev[x.id].id); if (r) { mk[x.id] = mercados1T(r); if (!Object.keys(mk[x.id]).length) log(`sin mercados de 1.ª parte: ${ev[x.id].n} (${r.length}) ${r.filter((m) => /half/i.test(m.name)).map((m) => `${m.name}/${m.state}`).join(', ').slice(0, 300)}`); } }
      const ids = con.map((x) => mk[x.id]?.[`${x.g[0] + x.g[1]}.5`]).filter(Boolean), nuevos = ids.filter((i) => !ct[i]);
      for (let i = 0; i < nuevos.length; i += 40) for (const c of (await get(`/markets/${nuevos.slice(i, i + 40).join(',')}/contracts/`))?.contracts || []) (ct[c.market_id] ||= {})[/^over/i.test(c.slug || c.name) ? 'o' : 'u'] = c.id;
      const Q = {}; let tq = 0; for (let i = 0; i < ids.length; i += 40) { Object.assign(Q, await get(`/markets/${ids.slice(i, i + 40).join(',')}/quotes/`) || {}); tq = Math.round(Date.now() / 1000); }
      for (const x of vivos) {
        vistos.add(x.id); ligas.add(x.liga); const c = ct[mk[x.id]?.[`${x.g[0] + x.g[1]}.5`]], p = c && [precio(Q[c.o]), precio(Q[c.u])], [r, tr] = st[x.id] || [];
        n.fotos++; if (r) n.remates++; if (p?.[0]?.[0]) n.precio++;
        anotar({ k: 'v', t: Math.round(t0 / 1000), id: x.id, liga: x.liga, l: x.l, v: x.v, m: x.m, g: x.g, r, tr, p: p || undefined, tq: p ? tq : undefined, sm: p ? ev[x.id].n : undefined });
      }
      log(`${new Date().toISOString().slice(11, 16)} en la 1.ª parte ${vivos.length} · con remates ${vivos.filter((x) => st[x.id]?.[0]).length} · en Smarkets ${con.length} · con precio ${ids.length} · ${JSON.stringify(n)} ligas ${ligas.size} · Smarkets ${estado.peticiones} ${JSON.stringify(estado.http)}`);
    } else log('LiveScore no responde');
    if (guardar && Date.now() - ultimo > 30 * 60000) { guardar(); ultimo = Date.now(); }
    await espera(Math.max(1000, Math.min(pausa - (Date.now() - t0), fin - Date.now())));
  }
  return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , dir = 'datos', min = '330'] = process.argv;
  const guardar = process.env.GUARDAR === '1' ? () => { try { execSync('git add -A && (git diff --cached --quiet || git commit -qm "primera parte en directo") && git push -q origin HEAD:primera-mitad-vivo', { cwd: dir, stdio: 'inherit' }); } catch (e) { console.log('no se pudo guardar:', e.message); } } : null;
  principal(dir, Number(min), { guardar }).then((n) => console.log('fin', JSON.stringify(n)));
}
