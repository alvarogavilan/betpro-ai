// Registro propio de TODOS los mercados de TODOS los deportes de Smarkets (API pública, sin clave ni cuenta) para poder
// probar a ciegas, dentro de unos meses, mercados que hoy no tienen historia gratis con cuotas (fútbol: ambos marcan,
// córners, tarjetas, marcador exacto…; tenis, baloncesto, hockey, esports, dardos, carreras…).
//   modo «fotos»:       eventos que empiezan en los próximos <ventana> min (80 por defecto) → mejor precio a favor (back)
//                       y en contra (lay) de cada selección, dinero disponible al mejor back y volumen del mercado.
//                       Con ventana 20 se repite cada 10 min para tener una foto muy cerca del inicio (precio de cierre).
//   modo «resultados»:  eventos ya jugados del registro → ganador/perdedor de cada selección según Smarkets.
//   modo «diagnostico»: imprime cómo responde la API (tipos de evento, parámetros, nombres de mercados). No guarda nada.
// Uso: node smarkets_registro.mjs <dir_registro> fotos [ventana_min] | resultados | diagnostico
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
const SM = 'https://api.smarkets.com/v3';
const [, , DIR = 'reg', MODO = 'fotos', VENT = '80'] = process.argv;
const CAB = { 'user-agent': 'Mozilla/5.0 (betpro-registro)', accept: 'application/json' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// ritmo prudente: como mucho ~3 peticiones por segundo, y si la API pide calma (429) se espera de verdad
const HUECO = 350; let ultima = 0; export const estado = { peticiones: 0, http: {} };
async function j(u, n = 3) {
  for (let i = 0; i < n; i++) {
    const w = ultima + HUECO - Date.now(); if (w > 0) await espera(w); ultima = Date.now(); estado.peticiones++;
    try {
      const r = await fetch(SM + u, { headers: CAB, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      estado.http[r.status] = (estado.http[r.status] || 0) + 1;
      if (r.status === 404 || r.status === 400 || r.status === 403) return null;   // no se insiste (y un 403 no se esquiva)
      if (r.status === 429) { await espera(15000 * (i + 1)); continue; }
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

// Tipos de evento que no son deporte (política, televisión, finanzas…) o que no son un partido/carrera concreto
const NO_DEPORTE = /politic|election|entertain|current_affair|tv_|television|award|financ|novelty|weather|reality|music|special|outright|season/i;
export const esDeporte = (t) => !!t && !NO_DEPORTE.test(t);

async function paginar(url, max, parar = () => false) {
  const evs = [];
  for (let k = 0; k < max && url; k++) {
    const r = await j(url); if (!r?.events) break;
    evs.push(...r.events); if (parar(r.events)) break;
    url = r.pagination?.next_page ? `/events/${r.pagination.next_page}` : null;
  }
  return evs;
}
/** Tipos de evento de deporte que tiene Smarkets ahora mismo (se descubren con la API una vez al día y se guardan). */
async function tiposDeporte() {
  const f = path.join(DIR, 'tipos.json'), hoy = new Date().toISOString().slice(0, 10);
  try { const c = JSON.parse(fs.readFileSync(f, 'utf8')); if (c.dia === hoy && c.tipos?.length) return c.tipos; } catch {}
  const evs = await paginar('/events/?state=upcoming&limit=500', 150);
  const cuenta = {}; for (const e of evs) if (e.type) cuenta[e.type] = (cuenta[e.type] || 0) + 1;
  const tipos = Object.keys(cuenta).filter(esDeporte).sort();
  if (!tipos.includes('football_match')) tipos.push('football_match');   // lo de antes no se rompe aunque falle el descubrimiento
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ dia: hoy, tipos, todos: cuenta }, null, 1) + '\n');
  console.log('tipos de evento descubiertos', JSON.stringify(cuenta));
  return tipos;
}
// Lista de eventos próximos (≤ 80 min) de la última vuelta de 30 min: las vueltas de 10 min la reutilizan (menos peticiones)
const CACHE = path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'smk_proximos.json');
async function proximos(ventana, ahora) {
  if (ventana <= 30) {
    try { const c = JSON.parse(fs.readFileSync(CACHE, 'utf8')); if (ahora - c.t < 45 * 60000) return c.evs; } catch {}
  }
  const tipos = await tiposDeporte(), evs = [], hasta = ahora + Math.max(ventana, 80) * 60000;
  for (const t of tipos) {
    // ordenados por hora de inicio: se para en cuanto una página pasa de la ventana
    const x = await paginar(`/events/?type=${t}&state=upcoming&sort=start_datetime,id&limit=500`, 60,
      (p) => p.length && Date.parse(p[p.length - 1].start_datetime) > hasta && Date.parse(p[0].start_datetime) <= Date.parse(p[p.length - 1].start_datetime));
    evs.push(...x.filter((e) => { const s = Date.parse(e.start_datetime); return s > ahora - 60000 && s < hasta; }));
  }
  const vistos = new Set(), unicos = evs.filter((e) => !vistos.has(e.id) && vistos.add(e.id));
  try { fs.writeFileSync(CACHE, JSON.stringify({ t: ahora, evs: unicos })); } catch {}
  return unicos;
}

async function mercadosDe(ids) {
  // varios ids por petición (separados por comas); si la API no lo acepta, uno a uno
  const out = [];
  for (const g of trozos(ids, 10)) {
    const r = await j(`/events/${g.join(',')}/markets/?limit=200`);
    if (r?.markets) out.push(...r.markets);
    else for (const id of g) { const x = await j(`/events/${id}/markets/`); if (x?.markets) out.push(...x.markets); }
  }
  return out;
}
async function contratosDe(mids) {
  const out = [];
  for (const g of trozos(mids, 40)) {
    const r = await j(`/markets/${g.join(',')}/contracts/`);
    if (r?.contracts) out.push(...r.contracts);
    else for (const id of g) { const x = await j(`/markets/${id}/contracts/`); if (x?.contracts) out.push(...x.contracts); }
  }
  return out;
}
async function cotizaciones(mids) {
  const out = {};
  for (const g of trozos(mids, 40)) {
    const r = await j(`/markets/${g.join(',')}/quotes/`);
    if (r) Object.assign(out, r);
    else for (const id of g) { const x = await j(`/markets/${id}/quotes/`); if (x) Object.assign(out, x); }
  }
  return out;
}
async function volumenes(mids) {
  const out = {};
  for (const g of trozos(mids, 40)) { const r = await j(`/markets/${g.join(',')}/volumes/`); for (const v of r?.volumes || []) out[v.market_id] = v.volume; }
  return out;
}

/** Filas de foto (una por evento) a partir de lo que devuelve la API. Pura: se prueba sin red. */
export function filasFoto(prox, ms, cs, qs, vols, ahora) {
  const porM = {}; for (const c of cs) (porM[c.market_id] ||= []).push(c);
  return prox.map((e) => {
    const merc = ms.filter((m) => String(m.event_id) === String(e.id)).map((m) => ({ id: m.id, n: m.name, s: m.slug, ...(vols[m.id] != null ? { vol: Math.round(+vols[m.id]) } : {}),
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
  const cs = await contratosDe(mids);
  const qs = await cotizaciones(mids);
  const vols = await volumenes(mids);
  const filas = filasFoto(prox, ms, cs, qs, vols, ahora).filter((f) => f.merc.length);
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

async function diagnostico() {
  const muestra = (o) => JSON.stringify(o).slice(0, 600);
  const p = await j('/events/?state=upcoming&limit=500');
  console.log('sin tipo: eventos', p?.events?.length, 'pagination', muestra(p?.pagination), '\nevento ejemplo', muestra(p?.events?.[0]));
  const evs = await paginar('/events/?state=upcoming&limit=500', 150);
  const cuenta = {}; for (const e of evs) cuenta[e.type] = (cuenta[e.type] || 0) + 1;
  console.log('upcoming total', evs.length, 'tipos', JSON.stringify(cuenta));
  const ahora = Date.now();
  for (const q of ['/events/?type=tennis_match&state=upcoming&sort=start_datetime,id&limit=5', '/events/?type_domain=tennis&state=upcoming&limit=5',
    '/events/?type=tennis_match&type=basketball_match&state=upcoming&limit=50', `/events/?type=football_match&state=upcoming&start_datetime_max=${new Date(ahora + 3 * 3600000).toISOString().slice(0, 19)}&limit=50`]) {
    const r = await j(q); console.log(q, '→', r ? `${r.events?.length} ${(r.events || []).map((e) => `${e.type}@${e.start_datetime}`).slice(0, 5).join(' ')}` : `null ${JSON.stringify(estado.http)}`);
  }
  const prox = evs.filter((e) => Date.parse(e.start_datetime) > ahora && Date.parse(e.start_datetime) < ahora + 24 * 3600000);
  const visto = new Set();
  for (const e of prox) {
    if (visto.has(e.type) || !esDeporte(e.type)) continue; visto.add(e.type);
    const ms = (await j(`/events/${e.id}/markets/`))?.markets || [];
    console.log(`\n== ${e.type} · ${e.name} · ${e.start_datetime} · ${e.full_slug} · mercados ${ms.length}`);
    console.log('  ', ms.slice(0, 25).map((m) => `${m.name} [${m.slug}|${m.market_type?.name || ''}${m.market_type?.param ? ':' + m.market_type.param : ''}]`).join(' · '));
    if (!ms.length) continue;
    const cs = (await j(`/markets/${ms[0].id}/contracts/`))?.contracts || [];
    const qs = (await j(`/markets/${ms[0].id}/quotes/`)) || {};
    console.log('   contratos de', ms[0].name, cs.map((c) => `${c.name} [${c.slug}|${c.contract_type?.name || ''}|${c.state_or_outcome}] q=${(qs[c.id]?.offers || []).length}/${(qs[c.id]?.bids || []).length}`).join(' · '));
  }
  const ids = prox.slice(0, 3).map((e) => e.id);
  const r1 = await j(`/events/${ids.join(',')}/markets/?limit=200`); console.log('\nvarios eventos con limit=200 →', r1?.markets?.length ?? 'null', JSON.stringify(estado.http));
  const r2 = await j(`/events/${ids.join(',')}/markets/?limit=500`); console.log('varios eventos con limit=500 →', r2?.markets?.length ?? 'null', JSON.stringify(estado.http));
  const mids = (r1?.markets || []).slice(0, 40).map((m) => m.id);
  const c1 = await j(`/markets/${mids.join(',')}/contracts/`); console.log('contratos de 40 mercados →', c1?.contracts?.length ?? 'null');
  const c2 = await j(`/markets/${mids.join(',')}/contracts/?limit=1000`); console.log('contratos con limit=1000 →', c2?.contracts?.length ?? 'null', JSON.stringify(estado.http));
  const q1 = await j(`/markets/${mids.join(',')}/quotes/`); console.log('cotizaciones de 40 mercados →', q1 ? Object.keys(q1).length : 'null');
  const v1 = await j(`/markets/${mids.join(',')}/volumes/`); console.log('volúmenes →', muestra(v1));
  console.log('peticiones', estado.peticiones, JSON.stringify(estado.http));
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1])))
  await (MODO === 'resultados' ? resultados() : MODO === 'diagnostico' ? diagnostico() : fotos());
