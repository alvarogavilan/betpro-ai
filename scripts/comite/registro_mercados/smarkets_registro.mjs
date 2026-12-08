// Registro propio de TODOS los mercados de fútbol de Smarkets (API pública, sin clave ni cuenta) para poder probar a ciegas,
// dentro de unos meses, los mercados que hoy no tienen historia gratis con cuotas: ambos marcan, córners, tarjetas,
// marcador exacto, descanso/final, otras líneas de goles, hándicaps, 2.ª parte…
//   modo «fotos»:      partidos que empiezan en los próximos 80 min → mejor precio a favor y en contra de cada selección.
//   modo «resultados»: partidos ya jugados del registro → ganador/perdedor de cada selección según Smarkets.
// Uso: node smarkets_registro.mjs <dir_registro> fotos|resultados
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const SM = 'https://api.smarkets.com/v3';
const [, , DIR, MODO = 'fotos'] = process.argv;
const CAB = { 'user-agent': 'Mozilla/5.0 (betpro-registro)', accept: 'application/json' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function j(u, n = 3) {
  for (let i = 0; i < n; i++) {
    try { const r = await fetch(SM + u, { headers: CAB, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch {}
    await espera(1500 * (i + 1));
  }
  return null;
}
const trozos = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(a.slice(i, i + k)); return o; };
const cuota = (p) => (p ? Math.round(10000 / p * 100) / 100 : null);
function anexar(f, filas) {
  if (!filas.length) return;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const prev = fs.existsSync(f) ? zlib.gunzipSync(fs.readFileSync(f)).toString() : '';
  fs.writeFileSync(f, zlib.gzipSync(prev + filas.map((x) => JSON.stringify(x)).join('\n') + '\n'));
}
const leerGz = (f) => (fs.existsSync(f) ? zlib.gunzipSync(fs.readFileSync(f)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

async function mercadosDe(ids) {
  // varios ids por petición (separados por comas); si la API no lo acepta, uno a uno
  const out = [];
  for (const g of trozos(ids, 20)) {
    const r = await j(`/events/${g.join(',')}/markets/?limit=500`);
    if (r?.markets) out.push(...r.markets);
    else for (const id of g) { const x = await j(`/events/${id}/markets/?limit=500`); if (x?.markets) out.push(...x.markets); }
  }
  return out;
}
async function contratosDe(mids) {
  const out = [];
  for (const g of trozos(mids, 50)) {
    const r = await j(`/markets/${g.join(',')}/contracts/?limit=1000`);
    if (r?.contracts) out.push(...r.contracts);
    else for (const id of g) { const x = await j(`/markets/${id}/contracts/`); if (x?.contracts) out.push(...x.contracts); }
  }
  return out;
}
async function cotizaciones(mids) {
  const out = {};
  for (const g of trozos(mids, 50)) {
    const r = await j(`/markets/${g.join(',')}/quotes/`);
    if (r) Object.assign(out, r);
    else for (const id of g) { const x = await j(`/markets/${id}/quotes/`); if (x) Object.assign(out, x); }
  }
  return out;
}

async function fotos() {
  const ahora = Date.now(), hasta = new Date(ahora + 80 * 60000).toISOString().slice(0, 19) + 'Z';
  const evs = [];
  // sin filtro de hora en la consulta (con él la API devolvía 0): se pagina y se filtra aquí
  let url = `/events/?type=football_match&state=upcoming&limit=500`;
  for (let k = 0; k < 80 && url; k++) {
    const r = await j(url);
    if (k === 0) console.log('primera página:', r?.events?.length ?? 'null', r?.events?.[0]?.start_datetime || '', hasta);
    if (!r?.events) break;
    evs.push(...r.events);
    url = r.pagination?.next_page ? `/events/${r.pagination.next_page}` : null;
  }
  const prox = evs.filter((e) => { const t = Date.parse(e.start_datetime); return t > ahora - 60000 && t < ahora + 80 * 60000; });
  const pri = evs.map((e) => e.start_datetime).filter((t) => Date.parse(t) > ahora).sort()[0];
  console.log('partidos próximos', prox.length, 'de', evs.length, '· el siguiente empieza', pri);
  if (!prox.length) return;
  const ms = await mercadosDe(prox.map((e) => e.id));
  const cs = await contratosDe(ms.map((m) => m.id));
  const qs = await cotizaciones(ms.map((m) => m.id));
  const porM = {}; for (const c of cs) (porM[c.market_id] ||= []).push(c);
  const filas = [];
  for (const e of prox) {
    const mm = ms.filter((m) => String(m.event_id) === String(e.id));
    const merc = mm.map((m) => ({ id: m.id, n: m.name, c: (porM[m.id] || []).map((c) => {
      const q = qs[c.id] || {}; const of = (q.offers || []).slice().sort((a, b) => a.price - b.price)[0]; const bi = (q.bids || []).slice().sort((a, b) => b.price - a.price)[0];
      return { id: c.id, n: c.name, s: c.slug, back: of ? cuota(of.price) : null, vb: of ? Math.round(of.quantity / 10000) : 0, lay: bi ? cuota(bi.price) : null };
    }) })).filter((m) => m.c.some((c) => c.back || c.lay));
    filas.push({ t: new Date(ahora).toISOString(), ev: e.id, nombre: e.name, inicio: e.start_datetime, comp: e.full_slug || e.parent_id, faltan: Math.round((Date.parse(e.start_datetime) - ahora) / 60000), merc });
  }
  const dia = new Date(ahora).toISOString().slice(0, 10);
  anexar(path.join(DIR, 'fotos', `${dia}.jsonl.gz`), filas);
  console.log('fotos guardadas', filas.length, '· mercados', filas.reduce((s, f) => s + f.merc.length, 0));
}

async function resultados() {
  const dirF = path.join(DIR, 'fotos'); if (!fs.existsSync(dirF)) return;
  const hecho = new Set(leerGz(path.join(DIR, 'resultados.jsonl.gz')).map((r) => r.ev));
  const pend = new Map();
  for (const f of fs.readdirSync(dirF).sort().slice(-10)) for (const x of leerGz(path.join(dirF, f))) {
    if (hecho.has(x.ev) || Date.parse(x.inicio) > Date.now() - 4 * 3600000) continue;
    const s = pend.get(x.ev) || new Set(); x.merc.forEach((m) => s.add(m.id)); pend.set(x.ev, s);
  }
  console.log('partidos por liquidar', pend.size);
  const filas = [];
  for (const g of trozos([...pend.keys()], 20)) {
    const mids = g.flatMap((ev) => [...pend.get(ev)]);
    const cs = await contratosDe(mids);
    const porM = {}; for (const c of cs) (porM[c.market_id] ||= []).push(c);
    for (const ev of g) {
      const r = {}; let algo = false;
      for (const mid of pend.get(ev)) for (const c of porM[mid] || []) {
        const o = c.state_or_outcome || c.outcome || c.state; r[c.id] = o; if (/winner|loser|won|lost|void|half/i.test(String(o))) algo = true;
      }
      if (algo) filas.push({ ev, t: new Date().toISOString(), res: r });
    }
  }
  anexar(path.join(DIR, 'resultados.jsonl.gz'), filas);
  console.log('liquidados', filas.length);
}
await (MODO === 'resultados' ? resultados() : fotos());
