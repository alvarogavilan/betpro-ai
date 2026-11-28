// Ligas menores de América (México, EE. UU./Canadá y segundas/terceras de Sudamérica)
// leídas de Wikipedia en español, portugués o inglés (CC BY-SA 4.0).
// Uso: NODE_USE_ENV_PROXY=1 node src/ligas/america.mjs [salida.json]
import fs from 'node:fs';
import { wikitextManyLang, pageUrl } from '../wiki-multi-america.mjs';
import { parseEsPt, templates } from '../parsers/es-pt.mjs';

// [liga como la llama Bet365, página exacta de Wikipedia, idioma]
// Títulos comprobados el 2026-11-28 con action=query&prop=revisions (se guardan ya resueltas las redirecciones).
export const LIGAS_AMERICA = [
  ['México - Liga de Expansión MX', 'Torneo Apertura 2026 Liga de Expansión', 'es'],
  ['México - Liga Premier Serie A', 'Anexo:Liga Premier A de México 2026-27', 'es'],
  ['México - Liga Premier Serie B', 'Anexo:Liga Premier B de México 2026-27', 'es'],
  ['México - Liga TDP', 'Anexo:Tercera División de México 2026-27', 'es'],
  ['EE. UU. - USL League One', '2026 USL League One season', 'en'],
  ['EE. UU. - MLS Next Pro', '2026 MLS Next Pro season', 'en'],
  ['Brasil - Serie B', 'Campeonato Brasileiro de Futebol de 2026 - Série B', 'pt'],
  ['Brasil - Serie C', 'Campeonato Brasileiro de Futebol de 2026 - Série C', 'pt'],
  ['Brasil - Serie D', 'Campeonato Brasileiro de Futebol de 2026 - Série D', 'pt'],
  ['Argentina - Primera Nacional', 'Campeonato de Primera Nacional 2026', 'es'],
  ['Argentina - Primera B Metropolitana', 'Campeonato de Primera B 2026 (Argentina)', 'es'],
  ['Argentina - Primera C', 'Campeonato de Primera C 2026 (Argentina)', 'es'],
  ['Argentina - Torneo Federal A', 'Torneo Federal A 2026', 'es'],
  ['Chile - Primera B', 'Liga de Ascenso de Chile 2026', 'es'],
  ['Chile - Segunda División', 'Liga de Segunda 2026', 'es'],
  ['Colombia - Primera B', 'Primera B 2026 (Colombia)', 'es'],
  ['Perú - Liga 2', 'Liga2 2026 (Perú)', 'es'],
  ['Perú - Liga 3', 'Liga3 2026 (Perú)', 'es'],
  ['Ecuador - Serie B', 'Serie B de Ecuador 2026', 'es'],
  ['Uruguay - Segunda División', 'Campeonato Uruguayo de Segunda División 2026', 'es'],
  ['Paraguay - División Intermedia', 'División Intermedia 2026', 'es'],
  ['Bolivia - Copa Simón Bolívar', 'Copa Simón Bolívar 2026 (Bolivia)', 'es'],
  ['Venezuela - Segunda División', 'Segunda División de Venezuela 2026', 'es'],
];

// ---------- nombres: unificar "Saltillo Soccer" con "Saltillo Soccer F. C." ----------
const STOP = new Set(['fc', 'f', 'c', 'cf', 'club', 'sc', 's', 'cd', 'ca', 'ac', 'de', 'del', 'la', 'el', 'y', 'e', 'do', 'da', 'futbol', 'futebol', 'football', 'b']);
const tokens = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/["'“”]/g, '').replace(/[^a-z0-9. ]+/g, ' ').split(/\s+/).filter(Boolean);
const core = (s) => tokens(s).map((t) => t.replace(/\.$/, '')).filter((t) => t && !STOP.has(t));

/** Equipo de la clasificación al que corresponde un nombre de los resultados (o null si es ambiguo). */
export function resolveName(name, known) {
  if (known.includes(name)) return name;
  const a = core(name).join(' ');
  const exact = known.filter((k) => core(k).join(' ') === a);
  if (exact.length === 1) return exact[0];
  const abbr = tokens(name);
  const fits = (short, long) => short.length && short.every((t) => {
    const p = t.replace(/\.$/, '');
    return long.some((l) => l === p || (t.endsWith('.') && l.startsWith(p)) || (p.length >= 4 && l.startsWith(p)));
  });
  const cand = known.filter((k) => {
    const ck = core(k), cn = abbr.map((t) => t).filter((t) => !STOP.has(t.replace(/\.$/, '')));
    return fits(cn, ck) || fits(ck, core(name));
  });
  return cand.length === 1 ? cand[0] : null;
}

// ---------- perfiles de liga (mismo formato que buildLeague de biblioteca.mjs) ----------
export function buildLeagueEsPt(liga, title, lang, parsed) {
  const { standings } = parsed;
  // Un equipo puede salir en varias tablas (apertura, clausura, acumulada, liguilla...): se usa la de más partidos.
  const teams = new Map();
  for (const t of standings) for (const e of t.equipos) {
    if (!e.nombre) continue;
    const prev = teams.get(e.nombre);
    if (!prev || prev.pj < e.pj) teams.set(e.nombre, { ...e, grupo: t.seccion || null });
  }
  const known = [...teams.keys()];
  const alias = new Map();
  const fix = (n) => { if (!known.length) return n; if (!alias.has(n)) alias.set(n, resolveName(n, known) || n); return alias.get(n); };
  // Con clasificación, solo cuentan los partidos entre equipos de la liga (la página puede traer
  // también copas, promociones o récords con rivales de otras categorías).
  const knownSet = new Set(known);
  const matches = parsed.matches.map((m) => ({ ...m, local: fix(m.local), visitante: fix(m.visitante) }))
    .filter((m) => !known.length || (knownSet.has(m.local) && knownSet.has(m.visitante)));
  // Si la página apenas trae resultados (p. ej. solo la final) frente a lo jugado según la
  // clasificación, esos pocos partidos no son representativos: se usa solo la clasificación.
  const jugados = [...teams.values()].reduce((s, t) => s + t.pj, 0) / 2;
  if (known.length && matches.length < jugados * 0.25) matches.length = 0;
  const descartados = parsed.matches.length - matches.length;
  const fromMatches = teams.size === 0; // sin clasificación: se calcula con los resultados
  const posOf = new Map();
  for (const t of standings) t.equipos.forEach((e, i) => { if (teams.get(e.nombre)?.grupo === (t.seccion || null) && !posOf.has(e.nombre)) posOf.set(e.nombre, i + 1); });
  const prof = (name) => {
    if (!teams.has(name)) teams.set(name, { nombre: name, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 });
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
      if (fromMatches) { t.pj++; t.gf += gf; t.gc += gc; if (gf > gc) t.g++; else if (gf < gc) t.p++; else t.e++; }
    }
  }
  const equipos = [...teams.values()].map((t) => {
    const out = { nombre: t.nombre, grupo: t.grupo || null, pos: posOf.get(t.nombre) ?? null, pj: t.pj, g: t.g, e: t.e, p: t.p, gf: t.gf, gc: t.gc,
      golesPorPartido: t.pj ? +((t.gf + t.gc) / t.pj).toFixed(2) : null };
    if (t.r?.pj) {
      const pc = (x) => Math.round((x / t.r.pj) * 100);
      Object.assign(out, { casa: t.casa, fuera: t.fuera, pctMas25: pc(t.r.over25), pctAmbosMarcan: pc(t.r.ambos),
        pctSinMarcar: pc(t.r.sinMarcar), pctPorteriaCero: pc(t.r.porteriaCero), pct00: pc(t.r.cero) });
    }
    return out;
  }).filter((t) => t.pj > 0 || t.casa);
  if (fromMatches) {
    equipos.sort((a, b) => (b.g * 3 + b.e) - (a.g * 3 + a.e) || (b.gf - b.gc) - (a.gf - a.gc));
    equipos.forEach((t, i) => { t.pos = i + 1; });
  }
  const totalGoals = matches.length ? matches.reduce((s, m) => s + m.gl + m.gv, 0) : equipos.reduce((s, t) => s + t.gf, 0);
  const totalMatches = matches.length || equipos.reduce((s, t) => s + t.pj, 0) / 2;
  return {
    liga, temporada: title, fuente: pageUrl(lang, title),
    partidos: Math.round(totalMatches), golesPorPartido: totalMatches ? +(totalGoals / totalMatches).toFixed(2) : null,
    pctMas25: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv > 2).length / matches.length) * 100) : null,
    pct00: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv === 0).length / matches.length) * 100) : null,
    conResultados: matches.length > 0, ...(descartados ? { partidosDescartados: descartados } : {}), equipos,
  };
}

// ---------- plantillas transcluidas con la tabla o los resultados ----------
const TPL_RE = /(tabla|tabela|clasificaci[oó]n|classifica[cç][aã]o|resultados|confrontos|posiciones|table|results|standings)/i;
export function tableTemplatesLang(text) {
  const out = new Set();
  for (const { name } of templates(text, /^[^#:][^:]*$/)) {
    if (/\d{4}/.test(name) && TPL_RE.test(name) && name.length < 140) out.add(name);
  }
  return [...out].slice(0, 30);
}

const includeText = (t) => t.replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '').replace(/<\/?(includeonly|onlyinclude)>/gi, '');

/** Sustituye cada {{Plantilla}} por su contenido (así conserva el encabezado de sección donde estaba). */
function inlineTemplates(text, contents) {
  return text.replace(/\{\{\s*([^{}|\n]+?)\s*(\|[^{}]*)?\}\}/g, (all, name) => {
    const c = contents.get(name.trim());
    return c ? `\n${includeText(c)}\n` : all;
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function buildAmerica(ligas = LIGAS_AMERICA, { fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const byLang = new Map();
  for (const [, t, lang] of ligas) { if (!byLang.has(lang)) byLang.set(lang, []); byLang.get(lang).push(t); }
  const pages = new Map(); // `${lang}|${title}` -> {title, text}
  for (const [lang, titles] of byLang) {
    const got = await wikitextManyLang(lang, titles, fetchImpl);
    for (const [t, v] of got) pages.set(`${lang}|${t}`, v);
    await sleep(3000);
  }
  // Segunda pasada: plantillas transcluidas, solo para páginas sin clasificación o sin resultados.
  const need = new Map(); // lang -> Set(templateName)
  for (const [, t, lang] of ligas) {
    const p = pages.get(`${lang}|${t}`);
    if (!p) continue;
    const r = parseEsPt(p.text, lang);
    if (r.standings.length && r.matches.length) continue;
    for (const n of tableTemplatesLang(p.text)) { if (!need.has(lang)) need.set(lang, new Set()); need.get(lang).add(n); }
  }
  for (const [lang, names] of need) {
    const list = [...names];
    const got = await wikitextManyLang(lang, list.map((n) => `Template:${n}`), fetchImpl);
    const contents = new Map(list.filter((n) => got.has(`Template:${n}`)).map((n) => [n, got.get(`Template:${n}`).text]));
    log(`[${lang}] plantillas: ${contents.size}/${list.length}`);
    for (const [, t, l] of ligas) {
      const p = l === lang && pages.get(`${lang}|${t}`);
      if (p) p.text = inlineTemplates(p.text, contents);
    }
    await sleep(3000);
  }
  const out = [], faltan = [];
  for (const [liga, t, lang] of ligas) {
    const p = pages.get(`${lang}|${t}`);
    if (!p) { log(`sin página: [${lang}] ${t}`); faltan.push({ liga, titulo: t, idioma: lang, motivo: 'sin página' }); continue; }
    const l = buildLeagueEsPt(liga, p.title, lang, parseEsPt(p.text, lang));
    if (l.equipos.length) {
      out.push(l);
      log(`${liga}: ${l.equipos.length} equipos, ${l.partidos} partidos, ${l.golesPorPartido} goles/partido${l.conResultados ? '' : ' (solo clasificación)'}`);
    } else { log(`sin tabla: ${p.title}`); faltan.push({ liga, titulo: p.title, idioma: lang, motivo: 'sin tabla' }); }
  }
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas: out, faltan };
}

if (process.argv[1] && process.argv[1].endsWith('america.mjs')) {
  const file = process.argv[2] || new URL('../../data/biblioteca-america.json', import.meta.url).pathname;
  buildAmerica(LIGAS_AMERICA, { log: (m) => console.log(m) }).then((lib) => {
    fs.mkdirSync(file.replace(/\/[^/]*$/, '') || '.', { recursive: true });
    fs.writeFileSync(file, JSON.stringify(lib));
    console.log(`Biblioteca América guardada: ${lib.ligas.length} ligas -> ${file}`);
  });
}
