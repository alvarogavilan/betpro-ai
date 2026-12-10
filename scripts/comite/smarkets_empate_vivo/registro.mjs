// Registro hacia delante del LIBRO REAL de Smarkets (exchange, API pública sin clave) del «Full-time result» de fútbol
// en directo: empate, local y visitante a ~+30, +45, +60 y +75 min del inicio programado.
//
// El comité de Polymarket aprobó el empate en directo a +30/+60 min con precios último/medio (no ejecutables) y el libro
// de fútbol de Polymarket es muy fino. Aquí se guarda, donde de verdad se apuesta (exchange tipo Betfair), el mejor
// precio a favor (back) con su dinero disponible, el mejor en contra (lay) y el MARCADOR del momento (el empate solo
// está vivo con el marcador igualado), para evaluar las reglas con cuotas a las que se podía apostar.
//
// Uso: node registro.mjs <dir_registro> fotos|resultados|prueba|sondeo
//   fotos       partidos en directo + fotos de los que están en una ventana [M, M+10) min + resultados pendientes
//   resultados  solo resultados de los partidos fotografiados ya terminados
//   prueba      una foto de TODOS los partidos de fútbol en directo ahora (sin ventana), imprime y no guarda nada
//   sondeo      imprime respuestas crudas (evento, mercados, contratos, cotizaciones, estado) de un partido en directo
// Estructura de <dir_registro>:
//   partidos.json            {id_evento: {nombre, comp, inicio, mercado, contratos{empate,local,visitante}, hechos[]}}
//   fotos/AAAA-MM-DD.jsonl   una línea por partido × minuto objetivo (fecha UTC de la foto)
//   resultados.json          {id_evento: {ganador: 'empate'|'local'|'visitante', marcador?, fuente, t}}
import fs from 'node:fs';
import path from 'node:path';

const SM = process.env.SM_API || 'https://api.smarkets.com/v3';
const CAB = { 'user-agent': 'Mozilla/5.0 (betpro-registro)', accept: 'application/json' };
export const MINUTOS = [30, 45, 60, 75];   // minutos objetivo desde el inicio programado
export const VENTANA = 10;                  // una foto vale si está en [M, M+VENTANA) min
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Mismo ritmo que el registro de mercados: 1 petición por segundo y, ante un 429, se espera de verdad
const HUECO = 1000; let ultima = 0; export const estado = { peticiones: 0, http: {} };
async function j(u, n = 3) {
  for (let i = 0; i < n; i++) {
    const w = ultima + HUECO - Date.now(); if (w > 0) await espera(w); ultima = Date.now(); estado.peticiones++;
    try {
      const r = await fetch(SM + u, { headers: CAB, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      estado.http[r.status] = (estado.http[r.status] || 0) + 1;
      if (r.status === 404 || r.status === 400 || r.status === 403) return null;
      if (r.status === 429) { await espera(30000 * (i + 1)); continue; }
    } catch { estado.http.red = (estado.http.red || 0) + 1; }
    await espera(1500 * (i + 1));
  }
  return null;
}
const trozos = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(a.slice(i, i + k)); return o; };
export const cuota = (p) => (p ? Math.round(10000 / p * 100) / 100 : null);
const cargar = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const guardarJ = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };

async function todo(ruta, clave, max = 20) {
  const out = []; let url = ruta, algo = false;
  for (let k = 0; k < max && url; k++) {
    const r = await j(url); if (!r?.[clave]) break;
    algo = true; out.push(...r[clave]);
    url = r.pagination?.next_page ? ruta.split('?')[0] + r.pagination.next_page : null;
  }
  return algo ? out : null;
}

// ------------------------------------------------------------------ catálogo
const enDirecto = async () => (await todo('/events/?type=football_match&state=live&sort=start_datetime,id&limit=50', 'events')) || [];

/** Mercado «Full-time result» (1X2) entre los mercados de un evento. */
export function mercado1x2(ms) {
  const es = (m) => /^(full[- ]?time result|match odds|1x2)$/i.test(String(m.name || '').trim()) || /^(full-?time-result|match-odds|winner-3-way)$/i.test(String(m.slug || ''));
  return ms.find(es) || null;
}
const nrm = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** {empate, local, visitante} → contrato, a partir de los contratos del 1X2 y del nombre «Local vs Visitante». */
export function lados(cs, nombreEv) {
  const emp = cs.find((c) => /^draw$/i.test(c.slug) || /^draw$/i.test(String(c.name).trim()));
  const resto = cs.filter((c) => c !== emp);
  if (!emp || resto.length !== 2) return null;
  let loc = resto.find((c) => /^home$/i.test(c.slug)), vis = resto.find((c) => /^away$/i.test(c.slug));
  if (!loc || !vis) {
    const [a, b] = String(nombreEv || '').split(/\s+vs\.?\s+/i).map(nrm);
    const pega = (c, x) => x && (nrm(c.name) === x || nrm(c.name).includes(x) || x.includes(nrm(c.name)));
    loc = resto.find((c) => pega(c, a)); vis = resto.find((c) => c !== loc && pega(c, b));
    if (!loc || !vis) {   // orden de display_order o el de la API
      const o = resto.slice().sort((x, y) => (x.display_order ?? 0) - (y.display_order ?? 0)); loc = o[0]; vis = o[1];
    }
  }
  return { empate: { id: emp.id, n: emp.name }, local: { id: loc.id, n: loc.name }, visitante: { id: vis.id, n: vis.name } };
}

/** Mejor back (oferta más barata: lo que se puede apostar a favor) y mejor lay (puja más alta), con su dinero. */
export function libro(q) {
  const of = (q?.offers || []).slice().sort((a, b) => a.price - b.price), bi = (q?.bids || []).slice().sort((a, b) => b.price - a.price);
  const o = of[0], b = bi[0];
  return { back: o ? cuota(o.price) : null, back_p: o ? o.price / 10000 : null, vb: o ? Math.round(o.quantity / 10000) : 0, qb: o?.quantity ?? null,
    lay: b ? cuota(b.price) : null, lay_p: b ? b.price / 10000 : null, vl: b ? Math.round(b.quantity / 10000) : 0, ql: b?.quantity ?? null,
    niveles: [of.length, bi.length] };
}

/** Marcador y reloj de /events/{ids}/states/ (si la API lo da). */
export function marcadorDe(st) {
  if (!st) return { marcador: null };
  const sc = st.scores?.current ?? st.score?.current ?? st.scores ?? null;
  let m = null;
  if (Array.isArray(sc) && sc.length === 2 && sc.every((x) => x !== null && x !== '' && !isNaN(+x))) m = sc.map(Number);
  else if (sc && typeof sc === 'object' && 'home' in sc && 'away' in sc) m = [+sc.home, +sc.away];
  return { marcador: m, periodo: st.match_period ?? st.period ?? null, reloj: st.clock?.match_time ?? st.match_time ?? null,
    reloj_parado: st.clock?.stopped ?? null, estado_ev: st.state ?? null, inicio_real: st.actual_start_datetime ?? null };
}
async function estados(ids) {
  const out = {};
  for (const g of trozos(ids, 20)) {
    const r = await j(`/events/${g.join(',')}/states/`);
    for (const s of r?.event_states || r?.states || []) out[String(s.id ?? s.event_id)] = s;
  }
  return out;
}
async function cotizaciones(mids) {
  const out = {};
  for (const g of trozos(mids, 40)) { const r = await j(`/markets/${g.join(',')}/quotes/`); if (r) Object.assign(out, r); }
  return out;
}
async function volumenes(mids) {
  const out = {};
  for (const g of trozos(mids, 40)) { const r = await j(`/markets/${g.join(',')}/volumes/`); for (const v of r?.volumes || []) out[v.market_id] = v.volume; }
  return out;
}

/** Añade al catálogo los partidos en directo nuevos (mercado 1X2 y contratos; no cambian, se piden una vez). */
async function catalogo(cat, evs) {
  const nuevos = evs.filter((e) => !cat[e.id]);
  for (const g of trozos(nuevos, 10)) {
    const ms = (await todo(`/events/${g.map((e) => e.id).join(',')}/markets/`, 'markets')) || [];
    const porEv = {}; for (const m of ms) (porEv[m.event_id] ||= []).push(m);
    const mk = g.map((e) => [e, mercado1x2(porEv[e.id] || [])]).filter(([, m]) => m);
    const cs = mk.length ? (await todo(`/markets/${mk.map(([, m]) => m.id).join(',')}/contracts/`, 'contracts')) || [] : [];
    for (const [e, m] of mk) {
      const l = lados(cs.filter((c) => String(c.market_id) === String(m.id)), e.name);
      if (!l) continue;
      cat[e.id] = { nombre: e.name, comp: e.full_slug || e.parent_id, inicio: e.start_datetime, inplay: e.inplay_enabled ?? null, mercado: m.id, contratos: l, hechos: [] };
    }
    for (const e of g) if (!cat[e.id]) cat[e.id] = { nombre: e.name, comp: e.full_slug || e.parent_id, inicio: e.start_datetime, sin1x2: true, hechos: [] };
  }
  for (const e of evs) if (cat[e.id] && e.start_datetime) cat[e.id].inicio = e.start_datetime;   // el inicio puede cambiar
  return cat;
}

/** Fila de foto de un partido (pura: se prueba sin red). */
export function fila(id, p, M, q, st, vol, ahora) {
  const ini = Date.parse(p.inicio), s = marcadorDe(st);
  const L = (k) => ({ ...libro(q[p.contratos[k].id]), id: p.contratos[k].id, n: p.contratos[k].n });
  const liga = String(p.comp || '').match(/\/football\/([^/]+)/)?.[1] || null;
  return { ev: id, nombre: p.nombre, liga, comp: p.comp, inicio: p.inicio, min_obj: M, min_real: Math.round((ahora - ini) / 6000) / 10,
    hora: new Date(ahora).toISOString().slice(0, 19) + 'Z', mercado: p.mercado, inplay: p.inplay ?? null, ...s,
    min_desde_real: s.inicio_real ? Math.round((ahora - Date.parse(s.inicio_real)) / 6000) / 10 : null,
    nivelado: s.marcador ? s.marcador[0] === s.marcador[1] : null, ...(vol != null ? { vol_mercado: Math.round(+vol) } : {}),
    empate: L('empate'), local: L('local'), visitante: L('visitante') };
}

async function fotos(dir, cat, prueba = false) {
  const evs = await enDirecto();
  console.log(`fútbol en directo en Smarkets: ${evs.length}`);
  await catalogo(cat, evs);
  const ahora = Date.now(), vivos = new Set(evs.map((e) => String(e.id))), tareas = [];
  for (const [id, p] of Object.entries(cat)) {
    if (p.sin1x2 || !vivos.has(String(id))) continue;
    const m = (ahora - Date.parse(p.inicio)) / 60000;
    if (prueba) { if (m >= -5 && m < 150) tareas.push([id, p, Math.round(m)]); continue; }
    for (const M of MINUTOS) if (M <= m && m < M + VENTANA && !p.hechos.includes(M)) tareas.push([id, p, M]);
  }
  const sin = Object.entries(cat).filter(([id, p]) => p.sin1x2 && vivos.has(String(id))).length;
  if (!tareas.length) { console.log(`fotos: 0 · partidos en directo sin 1X2 reconocido ${sin}`); return []; }
  const mids = [...new Set(tareas.map(([, p]) => p.mercado))];
  const [q, st, vol] = [await cotizaciones(mids), await estados([...new Set(tareas.map(([id]) => id))]), await volumenes(mids)];
  const t = Date.now();
  const filas = tareas.map(([id, p, M]) => fila(id, p, M, q, st[String(id)], vol[p.mercado], t));
  if (!prueba) {
    for (const [, p, M] of tareas) p.hechos.push(M);
    const f = path.join(dir, 'fotos', `${new Date(t).toISOString().slice(0, 10)}.jsonl`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, filas.map((x) => JSON.stringify(x)).join('\n') + '\n');
  }
  const conBack = filas.filter((f) => f.empate.back).length, conMarc = filas.filter((f) => f.marcador).length;
  console.log(`fotos: ${filas.length} (empate con back ${conBack} · con marcador ${conMarc}) · minutos ${[...new Set(tareas.map((x) => x[2]))].sort((a, b) => a - b)} · sin 1X2 ${sin}`);
  for (const f of filas.slice(0, prueba ? 15 : 4)) {
    const e = f.empate;
    console.log(`  ${String(f.nombre).slice(0, 40).padEnd(40)} ${String(f.liga || '').slice(0, 30).padEnd(30)} +${String(f.min_real).padStart(5)}' ` +
      `${f.marcador ? f.marcador.join('-') : '¿?'} ${f.periodo || ''} ${f.reloj ?? ''} · X back ${e.back} (${e.vb}) lay ${e.lay} · 1 ${f.local.back}/${f.local.lay} · 2 ${f.visitante.back}/${f.visitante.lay}`);
  }
  if (filas[0]) console.log('fila de muestra:', JSON.stringify(filas[0]));
  return filas;
}

// ------------------------------------------------------------------ resultados
const GANA = /^(winner|won|win)$/i;
async function resultadoEspn(p) {
  try {
    const { buscarEvento } = await import('../../../radar-betfair/src/liquidador.mjs');
    const [loc, vis] = String(p.nombre).split(/\s+vs\.?\s+/i); if (!vis) return null;
    const t = Date.parse(p.inicio), dias = [t - 86400000, t, t + 86400000].map((d) => new Date(d).toISOString().slice(0, 10).replace(/-/g, ''));
    const evs = [];
    for (const d of dias) {
      try { const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${d}`, { headers: CAB, signal: AbortSignal.timeout(20000) });
        if (r.ok) evs.push(...((await r.json()).events || [])); } catch {}
    }
    const ev = buscarEvento(evs, loc, vis); const c = ev?.competitions?.[0];
    if (!c?.status?.type?.completed) return null;
    const h = c.competitors.find((x) => x.homeAway === 'home'), a = c.competitors.find((x) => x.homeAway === 'away');
    const m = [+h.score, +a.score]; if (m.some(isNaN)) return null;
    return { ganador: m[0] === m[1] ? 'empate' : m[0] > m[1] ? 'local' : 'visitante', marcador: m, fuente: 'espn', espn: ev.id };
  } catch { return null; }
}
async function resultados(dir, cat) {
  const res = cargar(path.join(dir, 'resultados.json'), {});
  const ahora = Date.now();
  const pend = Object.entries(cat).filter(([id, p]) => !p.sin1x2 && p.hechos.length && !res[id] && ahora - Date.parse(p.inicio) > 130 * 60000);
  let nuevos = 0;
  for (const g of trozos(pend, 30)) {
    const cs = (await todo(`/markets/${[...new Set(g.map(([, p]) => p.mercado))].join(',')}/contracts/`, 'contracts')) || [];
    const porId = Object.fromEntries(cs.map((c) => [String(c.id), c]));
    const st = await estados(g.map(([id]) => id));
    for (const [id, p] of g) {
      const o = (k) => { const c = porId[String(p.contratos[k].id)]; return String(c?.state_or_outcome || c?.outcome || ''); };
      const gan = ['empate', 'local', 'visitante'].filter((k) => GANA.test(o(k)));
      const s = marcadorDe(st[String(id)]);
      if (gan.length === 1) { res[id] = { ganador: gan[0], ...(s.marcador ? { marcador: s.marcador } : {}), fuente: 'smarkets', t: new Date().toISOString() }; nuevos++; continue; }
      // sin liquidar en Smarkets: a partir de 4 h, el marcador final de ESPN (como hace el liquidador del repo)
      if (ahora - Date.parse(p.inicio) > 4 * 3600000) {
        const e = await resultadoEspn(p);
        if (e) { res[id] = { ...e, t: new Date().toISOString() }; nuevos++; }
      }
    }
  }
  for (const [id, p] of Object.entries(cat)) {   // limpiar el catálogo
    const edad = ahora - Date.parse(p.inicio);
    if ((res[id] && edad > 3 * 3600000) || edad > 5 * 86400000 || (!p.hechos.length && edad > 3 * 3600000)) delete cat[id];
  }
  guardarJ(path.join(dir, 'resultados.json'), res);
  console.log(`resultados: ${nuevos} nuevos · total ${Object.keys(res).length} · pendientes ${pend.length - nuevos}`);
}

async function sondeo() {
  const evs = await enDirecto();
  console.log('eventos en directo', evs.length, '· claves del evento:', Object.keys(evs[0] || {}).join(','));
  const e = evs.find((x) => Date.now() - Date.parse(x.start_datetime) > 20 * 60000) || evs[0]; if (!e) return;
  console.log('EVENTO', JSON.stringify(e).slice(0, 1500));
  const ms = (await j(`/events/${e.id}/markets/`))?.markets || [];
  console.log('MERCADOS', ms.length, JSON.stringify(ms.slice(0, 6).map((m) => [m.id, m.name, m.slug, m.state])));
  const m = mercado1x2(ms) || ms[0]; if (!m) return;
  const cs = await j(`/markets/${m.id}/contracts/`); console.log('CONTRATOS', JSON.stringify(cs).slice(0, 1500));
  console.log('COTIZACIONES', JSON.stringify(await j(`/markets/${m.id}/quotes/`)).slice(0, 1500));
  for (const u of [`/events/${e.id}/states/`, `/events/${e.id}/live_data/`, `/events/${e.id}/scores/`]) console.log('PRUEBA', u, '→', JSON.stringify(await j(u, 1)).slice(0, 1500));
  console.log('peticiones', estado.peticiones, JSON.stringify(estado.http));
}

const [, , DIR = 'reg', MODO = 'fotos'] = process.argv;
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  if (MODO === 'sondeo') await sondeo();
  else if (MODO === 'prueba') await fotos(DIR, {}, true);
  else {
    fs.mkdirSync(DIR, { recursive: true });
    const cat = cargar(path.join(DIR, 'partidos.json'), {});
    if (MODO === 'fotos') await fotos(DIR, cat);
    await resultados(DIR, cat);
    guardarJ(path.join(DIR, 'partidos.json'), cat);
    console.log('peticiones', estado.peticiones, JSON.stringify(estado.http));
  }
}
