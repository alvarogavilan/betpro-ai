// Registro propio de TODOS los mercados de TODOS los deportes de Smarkets (API pública, sin clave ni cuenta) para poder
// probar a ciegas, dentro de unos meses, mercados que hoy no tienen historia gratis con cuotas (fútbol: ambos marcan,
// córners, tarjetas, marcador exacto…; tenis, baloncesto, hockey, esports, dardos, carreras…).
//   modo «fotos»:       eventos que empiezan en los próximos <ventana> min (80 por defecto) → mejor precio a favor (back)
//                       y en contra (lay) de cada selección, dinero disponible al mejor back y volumen del mercado.
//                       Con ventana 20 se repite cada 10 min para tener una foto muy cerca del inicio (precio de cierre).
//   modo «resultados»:  eventos ya jugados del registro → ganador/perdedor de cada selección según Smarkets.
// Uso: node smarkets_registro.mjs <dir_registro> fotos [ventana_min] | resultados
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
const SM = 'https://api.smarkets.com/v3';
const [, , DIR = 'reg', MODO = 'fotos', VENT = '80'] = process.argv;
const CAB = { 'user-agent': 'Mozilla/5.0 (research-client)', accept: 'application/json' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// ritmo prudente: como mucho ~3 peticiones por segundo, y si la API pide calma (429) se espera de verdad
const HUECO = 1000; let ultima = 0; export const estado = { peticiones: 0, http: {} };
export async function j(u, n = 3) {
  for (let i = 0; i < n; i++) {
    const w = ultima + HUECO - Date.now(); if (w > 0) await espera(w); ultima = Date.now(); estado.peticiones++;
    try {
      const r = await fetch(SM + u, { headers: CAB, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      estado.http[r.status] = (estado.http[r.status] || 0) + 1;
      if (r.status === 404 || r.status === 400 || r.status === 403) return null;   // no se insiste (y un 403 no se esquiva)
      if (r.status === 429) { await espera(30000 * (i + 1)); continue; }
    } catch { estado.http.red = (estado.http.red || 0) + 1; }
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

// Tipos de evento que no son un partido/carrera de deporte (mercados a largo plazo, política, menús de la web…)
const NO_DEPORTE = /^(generic|top_level_event)$|politic|election|entertain|current_affair|tv_|television|award|financ|novelty|weather|reality|music|special|outright|season/i;
export const esDeporte = (t) => !!t && !NO_DEPORTE.test(t);
const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';

/** Sigue la paginación de la API (next_page = «?…&pagination_last_id=…» sobre la misma ruta). */
export async function todo(ruta, clave, max = 40) {
  const out = []; let url = ruta, algo = false;
  for (let k = 0; k < max && url; k++) {
    const r = await j(url); if (!r?.[clave]) break;
    algo = true; out.push(...r[clave]);
    url = r.pagination?.next_page ? ruta.split('?')[0] + r.pagination.next_page : null;
  }
  return algo ? out : null;
}
/** Eventos de TODOS los deportes que empiezan en la ventana (una consulta por hora de inicio, sin tipo: el tipo se descubre). */
async function proximos(ventana, ahora) {
  const evs = await todo(`/events/?state=upcoming&start_datetime_min=${iso(ahora - 60000)}&start_datetime_max=${iso(ahora + ventana * 60000)}&sort=start_datetime,id&limit=50`, 'events', 30) || [];
  const tipos = {}; for (const e of evs) tipos[e.type] = (tipos[e.type] || 0) + 1;
  try {   // tipos de evento vistos (para saber qué deportes entran en el registro)
    const f = path.join(DIR, 'tipos.json'); let c = {}; try { c = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    for (const [t, n] of Object.entries(tipos)) c[t] = { eventos: (c[t]?.eventos || 0) + n, registrado: esDeporte(t), ultimo: iso(ahora) };
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(f, JSON.stringify(c, null, 1) + '\n');
  } catch {}
  return evs.filter((e) => esDeporte(e.type));
}

export async function mercadosDe(ids) {
  // varios ids por petición (separados por comas); si la API no lo acepta, uno a uno
  const out = [];
  for (const g of trozos(ids, 10)) {
    const r = await todo(`/events/${g.join(',')}/markets/`, 'markets');
    if (r) out.push(...r);
    else for (const id of g) out.push(...(await todo(`/events/${id}/markets/`, 'markets') || []));
  }
  return out;
}
// Los contratos (nombre y tipo de cada selección) no cambian: se guardan en el disco del runner y solo se piden los nuevos
const CACHE_C = path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'smk_contratos.json');
export async function contratosDe(mids, cache = false) {
  let memo = {}; if (cache) try { memo = JSON.parse(fs.readFileSync(CACHE_C, 'utf8')); } catch {}
  const out = [], falta = [];
  for (const m of mids) if (memo[m]) out.push(...memo[m]); else falta.push(m);
  for (const g of trozos(falta, 40)) {
    let r = await todo(`/markets/${g.join(',')}/contracts/`, 'contracts');
    if (!r) { r = []; for (const id of g) r.push(...(await todo(`/markets/${id}/contracts/`, 'contracts') || [])); }
    out.push(...r);
    if (cache) for (const c of r) (memo[c.market_id] ||= []).push({ id: c.id, market_id: c.market_id, name: c.name, slug: c.slug });
  }
  if (cache) try { fs.writeFileSync(CACHE_C, JSON.stringify(memo)); } catch {}
  return out;
}
/** Precios de cada mercado. En `horas` queda el segundo en que se leyó cada uno: una foto grande tarda hasta 35 min y `t` es la hora de empezar. */
export async function cotizaciones(mids, horas = {}) {
  const out = {};
  for (const g of trozos(mids, 40)) {
    const r = await j(`/markets/${g.join(',')}/quotes/`);
    for (const id of g) horas[id] = Math.round(Date.now() / 1000);
    if (r) Object.assign(out, r);
    else for (const id of g) { const x = await j(`/markets/${id}/quotes/`); horas[id] = Math.round(Date.now() / 1000); if (x) Object.assign(out, x); }
  }
  return out;
}
async function volumenes(mids) {
  const out = {};
  for (const g of trozos(mids, 40)) { const r = await j(`/markets/${g.join(',')}/volumes/`); for (const v of r?.volumes || []) out[v.market_id] = v.volume; }
  return out;
}

/** Filas de foto (una por evento) a partir de lo que devuelve la API. Pura: se prueba sin red. */
export function filasFoto(prox, ms, cs, qs, vols, ahora, horas = {}) {
  const porM = {}; for (const c of cs) (porM[c.market_id] ||= []).push(c);
  return prox.map((e) => {
    const merc = ms.filter((m) => String(m.event_id) === String(e.id)).map((m) => ({ id: m.id, n: m.name, s: m.slug, ...(vols[m.id] != null ? { vol: Math.round(+vols[m.id]) } : {}), ...(horas[m.id] ? { h: horas[m.id] } : {}),   // h: hora real de lectura (segundos)
      c: (porM[m.id] || []).map((c) => {
        const q = qs[c.id] || {}; const of = (q.offers || []).slice().sort((a, b) => a.price - b.price)[0]; const bi = (q.bids || []).slice().sort((a, b) => b.price - a.price)[0];
        return { id: c.id, n: c.name, s: c.slug, back: of ? cuota(of.price) : null, vb: of ? Math.round(of.quantity / 10000) : 0, lay: bi ? cuota(bi.price) : null };
      }) })).filter((m) => m.c.some((c) => c.back || c.lay));
    return { t: new Date(ahora).toISOString(), ev: e.id, dep: e.type, nombre: e.name, inicio: e.start_datetime, comp: e.full_slug || e.parent_id, faltan: Math.round((Date.parse(e.start_datetime) - ahora) / 60000), merc };
  });
}

async function fotos() {
  const ahora = Date.now(), ventana = Math.max(5, +VENT || 80);
  const evs = await proximos(ventana, ahora);
  const prox = evs.filter((e) => { const t = Date.parse(e.start_datetime); return t > ahora - 60000 && t < ahora + ventana * 60000; });
  const porDep = {}; for (const e of prox) porDep[e.type] = (porDep[e.type] || 0) + 1;
  console.log(`ventana ${ventana} min · eventos próximos ${prox.length}`, JSON.stringify(porDep));
  if (!prox.length) return;
  const ms = await mercadosDe(prox.map((e) => e.id));
  const mids = ms.map((m) => m.id);
  const cs = await contratosDe(mids, true);
  const horas = {}, qs = await cotizaciones(mids, horas);
  const vols = await volumenes(mids);
  const filas = filasFoto(prox, ms, cs, qs, vols, ahora, horas).filter((f) => f.merc.length);
  const dia = new Date(ahora).toISOString().slice(0, 10);
  anexar(path.join(DIR, 'fotos', `${dia}.jsonl.gz`), filas);
  const fd = {}; for (const f of filas) fd[f.dep] = (fd[f.dep] || 0) + 1;
  console.log(`fotos guardadas ${filas.length} · mercados ${filas.reduce((s, f) => s + f.merc.length, 0)} · por deporte ${JSON.stringify(fd)} · mercados ${ms.length} contratos ${cs.length} cotizaciones ${Object.keys(qs).length} · peticiones ${estado.peticiones} ${JSON.stringify(estado.http)}`);
}

const LIQ = /winner|loser|won|lost|void|half/i;
async function resultados() {
  const dirF = path.join(DIR, 'fotos'); if (!fs.existsSync(dirF)) return;
  const hecho = new Set(leerGz(path.join(DIR, 'resultados.jsonl.gz')).map((r) => r.ev));
  const pend = new Map(), ini = new Map();
  for (const f of fs.readdirSync(dirF).sort().slice(-10)) for (const x of leerGz(path.join(dirF, f))) {
    if (hecho.has(x.ev) || Date.parse(x.inicio) > Date.now() - 4 * 3600000) continue;
    const s = pend.get(x.ev) || new Set(); x.merc.forEach((m) => s.add(m.id)); pend.set(x.ev, s); ini.set(x.ev, Date.parse(x.inicio));
  }
  console.log('eventos por liquidar', pend.size);
  const filas = [];
  for (const g of trozos([...pend.keys()], 10)) {
    const mids = g.flatMap((ev) => [...pend.get(ev)]);
    const cs = await contratosDe(mids);
    const porM = {}; for (const c of cs) (porM[c.market_id] ||= []).push(c);
    for (const ev of g) {
      const r = {}; let si = 0, no = 0;
      for (const mid of pend.get(ev)) for (const c of porM[mid] || []) {
        const o = c.state_or_outcome || c.outcome || c.state; r[c.id] = o; if (LIQ.test(String(o))) si++; else no++;
      }
      // se apunta cuando casi todo está liquidado (o a los 3 días con lo que haya): así no se pierden mercados que tardan
      if (si && (si >= 0.9 * (si + no) || Date.now() - ini.get(ev) > 3 * 86400000)) filas.push({ ev, t: new Date().toISOString(), res: r });
    }
  }
  anexar(path.join(DIR, 'resultados.jsonl.gz'), filas);
  console.log('liquidados', filas.length, '· peticiones', estado.peticiones, JSON.stringify(estado.http));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1])))
  await (MODO === 'resultados' ? resultados() : fotos());
