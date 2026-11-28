// Biblioteca propia de ligas menores, construida con las páginas de temporada de Wikipedia
// (licencia CC BY-SA: se puede reutilizar citando la fuente).
// De cada liga saca la clasificación y, si existe, la tabla de resultados partido a partido.
// Uso: node src/biblioteca.mjs [salida.json]
import fs from 'node:fs';

const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'LeagueTablesResearch/1.0 (non-commercial research script; low request rate)';

// Temporadas a leer: [liga como la llama Bet365, página de Wikipedia]
export const LIGAS = [
  ['Inglaterra - National League', '2026–27 National League'],
  ['Inglaterra - Northern Premier League', '2026–27 Northern Premier League'],
  ['Inglaterra - Southern League', '2026–27 Southern Football League'],
  ['Inglaterra - Isthmian League', '2026–27 Isthmian League'],
  ['Escocia - League Two', '2026–27 Scottish League Two'],
  ['Escocia - Highland League', '2026–27 Highland Football League'],
  ['Escocia - Lowland League', '2026–27 Lowland Football League'],
  ['Países Bajos - Tweede Divisie', '2026–27 Tweede Divisie'],
  ['Países Bajos - Derde Divisie', '2026–27 Derde Divisie'],
  ['Bélgica - Primera División B', '2026–27 Challenger Pro League'],
  ['Bélgica - División 1 Nacional', '2026–27 Belgian Division 1'],
  ['Austria - 2ª Liga', '2026–27 Austrian Football Second League'],
  ['Alemania - Regionalliga Nord', '2026–27 Regionalliga Nord'],
  ['Alemania - Regionalliga West', '2026–27 Regionalliga West'],
  ['Alemania - Regionalliga Südwest', '2026–27 Regionalliga Südwest'],
  ['Alemania - Regionalliga Bayern', '2026–27 Regionalliga Bayern'],
  ['Alemania - Regionalliga Nordost', '2026–27 Regionalliga Nordost'],
  ['España - Primera Federación', '2026–27 Primera Federación'],
  ['España - Segunda Federación', '2026–27 Segunda Federación'],
  ['Italia - Serie C', '2026–27 Serie C'],
  ['Portugal - Liga 3', '2026–27 Liga 3 (Portugal)'],
  ['Dinamarca - 1ª División', '2026–27 Danish 1st Division'],
  ['Suiza - Challenge League', '2026–27 Swiss Challenge League'],
  ['Irlanda - First Division', '2026 League of Ireland First Division'],
  ['Irlanda - Premier Division', '2026 League of Ireland Premier Division'],
  ['Noruega - 1ª División', '2026 Norwegian First Division'],
  ['Suecia - Superettan', '2026 Superettan'],
  ['Brasil - Serie B', '2026 Campeonato Brasileiro Série B'],
  ['Brasil - Serie C', '2026 Campeonato Brasileiro Série C'],
  ['Argentina - Primera Nacional', '2026 Primera Nacional'],
  ['Chile - Primera B', '2026 Primera B de Chile'],
  ['Colombia - Primera B', '2026 Categoría Primera B'],
  ['EE. UU. - USL Championship', '2026 USL Championship season'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wikitext(title, fetchImpl = globalThis.fetch) {
  const url = `${API}?action=parse&format=json&prop=wikitext&redirects=1&page=${encodeURIComponent(title)}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 30) * 1000 + 1000); continue; }
    const data = await res.json().catch(() => null);
    if (!data || data.error) return null;
    return { title: data.parse.title, text: data.parse.wikitext['*'] };
  }
  return null;
}

const cleanName = (s = '') => s
  .replace(/\{\{[^{}]*\|([^{}|]+)\}\}/g, '$1')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
  .replace(/<[^>]+>/g, '').replace(/'''?/g, '').replace(/\s*\((?:[A-Z]|C|P|R|Q)\)\s*$/g, '').trim();

/** Bloques {{#invoke:Sports table|...}} y {{#invoke:Sports results|...}} con su contenido. */
function invokeBlocks(text, moduleName) {
  const out = [];
  const re = new RegExp(`\\{\\{\\s*#invoke:\\s*${moduleName}\\s*\\|`, 'gi');
  let m;
  while ((m = re.exec(text))) {
    let depth = 0, i = m.index;
    for (; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
      else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) break; }
    }
    out.push(text.slice(m.index, i + 1));
  }
  return out;
}

/** Parámetros |clave=valor de un bloque (respeta plantillas y enlaces anidados). */
function params(block) {
  const body = block.replace(/^\{\{[^|]*\|/, '').replace(/\}\}$/, '');
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth > 0) { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  const p = {};
  for (const x of parts) {
    const k = x.indexOf('=');
    if (k > 0) p[x.slice(0, k).trim()] = x.slice(k + 1).replace(/<!--[\s\S]*?-->/g, '').trim();
  }
  return p;
}

const num = (v) => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : 0; };

function matchesOf(p, names) {
  const out = [];
  for (const [k, v] of Object.entries(p)) {
    const m = /^match_(.+?)_(.+)$/.exec(k);
    if (!m) continue;
    const s = /(\d+)\s*[–\-−]\s*(\d+)/.exec(String(v).replace(/\[\[[^\]]*\|([^\]]*)\]\]/g, '$1'));
    if (!s) continue;
    out.push({ local: names[m[1]] || m[1], visitante: names[m[2]] || m[2], gl: +s[1], gv: +s[2] });
  }
  return out;
}

function namesOf(p) {
  const names = {};
  for (const [k, v] of Object.entries(p)) { const m = /^name_(.+)$/.exec(k); if (m) names[m[1]] = cleanName(v); }
  return names;
}

export function parseStandings(text) {
  const tables = [];
  for (const block of invokeBlocks(text, 'Sports table')) {
    const p = params(block);
    const order = (p.team_order || p.default_order || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (order.length < 4) continue;
    const names = namesOf(p);
    const hasWDL = order.some((c) => p[`win_${c}`] !== undefined && p[`win_${c}`] !== '');
    let teams;
    if (hasWDL) {
      teams = order.map((c) => {
        const w = num(p[`win_${c}`]), d = num(p[`draw_${c}`]), l = num(p[`loss_${c}`]);
        return { codigo: c, nombre: names[c] || c, pj: w + d + l, g: w, e: d, p: l, gf: num(p[`gf_${c}`]), gc: num(p[`ga_${c}`]) };
      });
    } else {
      // Clasificación generada a partir de los resultados partido a partido del propio bloque.
      const acc = Object.fromEntries(order.map((c) => [c, { codigo: c, nombre: names[c] || c, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 }]));
      for (const [k, v] of Object.entries(p)) {
        const m = /^match_(.+?)_(.+)$/.exec(k);
        const sc = m && /(\d+)\s*[–\-−]\s*(\d+)/.exec(String(v).replace(/\[\[[^\]]*\|([^\]]*)\]\]/g, '$1'));
        if (!sc || !acc[m[1]] || !acc[m[2]]) continue;
        const [h, a, gh, ga] = [acc[m[1]], acc[m[2]], +sc[1], +sc[2]];
        h.pj++; a.pj++; h.gf += gh; h.gc += ga; a.gf += ga; a.gc += gh;
        if (gh > ga) { h.g++; a.p++; } else if (gh < ga) { a.g++; h.p++; } else { h.e++; a.e++; }
      }
      teams = Object.values(acc);
    }
    teams.forEach((t) => { t.pts = t.g * 3 + t.e; });
    teams.sort((a, b) => b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf);
    teams.forEach((t, i) => { t.pos = i + 1; });
    tables.push({ seccion: cleanName(p.section || p.title || ''), equipos: teams });
  }
  return tables;
}

export function parseResults(text) {
  const matches = [];
  for (const mod of ['Sports results', 'Sports table']) {
    for (const block of invokeBlocks(text, mod)) { const p = params(block); matches.push(...matchesOf(p, namesOf(p))); }
  }
  // Un mismo partido puede aparecer en las dos tablas: se cuenta una vez.
  const seen = new Set();
  return matches.filter((m) => { const k = `${m.local}|${m.visitante}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Perfiles de equipo a partir de los resultados (si hay) o de la clasificación. */
export function buildLeague(liga, title, text) {
  const tables = parseStandings(text);
  const matches = parseResults(text);
  const teams = new Map();
  for (const t of tables) for (const e of t.equipos) teams.set(e.nombre, { ...e, grupo: t.seccion || null });
  const prof = (name) => {
    if (!teams.has(name)) teams.set(name, { nombre: name, pos: null, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 });
    const t = teams.get(name);
    t.casa ??= { pj: 0, gf: 0, gc: 0 }; t.fuera ??= { pj: 0, gf: 0, gc: 0 };
    t.r ??= { pj: 0, over25: 0, ambos: 0, sinMarcar: 0, porteriaCero: 0, cero: 0 };
    return t;
  };
  for (const m of matches) {
    const h = prof(m.local), a = prof(m.visitante);
    h.casa.pj++; h.casa.gf += m.gl; h.casa.gc += m.gv;
    a.fuera.pj++; a.fuera.gf += m.gv; a.fuera.gc += m.gl;
    for (const [t, gf, gc] of [[h, m.gl, m.gv], [a, m.gv, m.gl]]) {
      t.r.pj++; if (gf + gc > 2) t.r.over25++; if (gf > 0 && gc > 0) t.r.ambos++;
      if (gf === 0) t.r.sinMarcar++; if (gc === 0) t.r.porteriaCero++; if (gf + gc === 0) t.r.cero++;
    }
  }
  const equipos = [...teams.values()].map((t) => {
    const out = { nombre: t.nombre, grupo: t.grupo || null, pos: t.pos, pj: t.pj, g: t.g, e: t.e, p: t.p, gf: t.gf, gc: t.gc,
      golesPorPartido: t.pj ? +((t.gf + t.gc) / t.pj).toFixed(2) : null };
    if (t.r?.pj) {
      const pc = (x) => Math.round((x / t.r.pj) * 100);
      Object.assign(out, { casa: t.casa, fuera: t.fuera, pctMas25: pc(t.r.over25), pctAmbosMarcan: pc(t.r.ambos),
        pctSinMarcar: pc(t.r.sinMarcar), pctPorteriaCero: pc(t.r.porteriaCero), pct00: pc(t.r.cero) });
    }
    return out;
  }).filter((t) => t.pj > 0 || t.casa);
  const totalGoals = matches.length ? matches.reduce((s, m) => s + m.gl + m.gv, 0)
    : equipos.reduce((s, t) => s + t.gf, 0);
  const totalMatches = matches.length || equipos.reduce((s, t) => s + t.pj, 0) / 2;
  return {
    liga, temporada: title, fuente: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    partidos: Math.round(totalMatches), golesPorPartido: totalMatches ? +(totalGoals / totalMatches).toFixed(2) : null,
    pctMas25: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv > 2).length / matches.length) * 100) : null,
    pct00: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv === 0).length / matches.length) * 100) : null,
    conResultados: matches.length > 0, equipos,
  };
}

async function searchTitle(q, fetchImpl = globalThis.fetch) {
  const url = `${API}?action=query&list=search&format=json&srlimit=1&srsearch=${encodeURIComponent(q)}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 30) * 1000 + 1000); continue; }
    const d = await res.json().catch(() => null);
    return d?.query?.search?.[0]?.title || null;
  }
  return null;
}

/** Plantillas transcluidas que contienen la tabla o los resultados (p. ej. {{2026–27 National League table}}). */
export function tableTemplates(text) {
  const out = new Set();
  const re = /\{\{\s*([^{}|#]*?(?:table|Table|results|Results|standings|Standings)[^{}|]*?)\s*(?:\||\}\})/g;
  let m;
  while ((m = re.exec(text))) { const n = m[1].trim(); if (/\d{4}/.test(n) && n.length < 120) out.add(n); }
  return [...out].slice(0, 6);
}

/** Hasta 50 páginas en una sola petición (mucho más amable con los límites de Wikipedia). */
export async function wikitextMany(titles, fetchImpl = globalThis.fetch) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(chunk.join('|'))}`;
    let data = null;
    for (let attempt = 0; attempt < 8 && !data; attempt++) {
      const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 30) * 1000 + 2000); continue; }
      data = await res.json().catch(() => null);
    }
    if (!data?.query) continue;
    // Mapa del título pedido al título final (normalizaciones y redirecciones).
    const alias = new Map();
    for (const n of data.query.normalized || []) alias.set(n.from, n.to);
    for (const r of data.query.redirects || []) alias.set(r.from, r.to);
    const byTitle = new Map((data.query.pages || []).filter((p) => !p.missing && p.revisions).map((p) => [p.title, p.revisions[0].slots.main.content]));
    for (const t of chunk) {
      let final = t; for (let k = 0; k < 3 && alias.has(final); k++) final = alias.get(final);
      if (byTitle.has(final)) out.set(t, { title: final, text: byTitle.get(final) });
    }
    await sleep(3000);
  }
  return out;
}

export async function buildLibrary(ligas = LIGAS, { fetchImpl, log = () => {} } = {}) {
  const pages = await wikitextMany(ligas.map(([, t]) => t), fetchImpl);
  // Segunda pasada: plantillas con la tabla, para las páginas que no la traen dentro.
  const need = new Map();
  for (const [, t] of ligas) {
    const p = pages.get(t);
    if (p && !parseResults(p.text).length) for (const tpl of tableTemplates(p.text)) need.set(tpl.startsWith('Template:') ? tpl : `Template:${tpl}`, t);
  }
  const tpls = need.size ? await wikitextMany([...need.keys()], fetchImpl) : new Map();
  for (const [tpl, t] of need) { const x = tpls.get(tpl); if (x) pages.get(t).text += '\n' + x.text; }
  const out = [];
  for (const [liga, t] of ligas) {
    const p = pages.get(t);
    if (!p) { log(`sin página: ${t}`); continue; }
    const l = buildLeague(liga, p.title, p.text);
    if (l.equipos.length) { out.push(l); log(`${liga}: ${l.equipos.length} equipos, ${l.partidos} partidos, ${l.golesPorPartido} goles/partido${l.conResultados ? '' : ' (solo clasificación)'}`); }
    else log(`sin tabla: ${p.title}`);
  }
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas: out };
}

if (process.argv[1] && process.argv[1].endsWith('biblioteca.mjs')) {
  const file = process.argv[2] || new URL('../data/biblioteca.json', import.meta.url).pathname;
  buildLibrary(LIGAS, { log: (m) => console.log(m) }).then((lib) => {
    fs.mkdirSync(new URL('.', `file://${file}`).pathname, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(lib));
    console.log(`Biblioteca guardada: ${lib.ligas.length} ligas -> ${file}`);
  });
}
