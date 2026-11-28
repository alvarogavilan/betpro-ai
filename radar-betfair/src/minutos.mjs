// Minutos de gol a partir de las fichas de partido de Wikipedia (licencia CC BY-SA 4.0).
// La biblioteca (biblioteca.mjs) solo tiene resultados finales; aquí se leen las plantillas
// {{Football box}}, {{Football box collapsible}}, {{footballbox}}, {{Partido}}, {{Futebol caixa}}...
// cuyos parámetros goals1/goals2 (goleslocal/golesvisita, gols1/gols2) traen los minutos
// ({{goal|23}}, {{gol|45+1|pen.}}, 23'). Con ellos se calcula el resultado al descanso, el
// % de partidos con gol en la 1ª parte y la distribución de goles por tramos de 15 minutos.
// Uso: node src/minutos.mjs [salida.json]
import fs from 'node:fs';
import { parseStandings, tableTemplates } from './biblioteca.mjs';
import { FUENTES_MINUTOS, TEMPORADAS_MINUTOS } from './ligas/minutos-fuentes.mjs';

const UA = 'LeagueTablesResearch/1.0 (non-commercial research script; low request rate)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TRAMOS = ['0-15', '16-30', '31-45+', '46-60', '61-75', '76-90+'];

// ---------------------------------------------------------------- red (MediaWiki API) ----------

/** Wikitexto de hasta 50 páginas por petición, en cualquier Wikipedia (en, es, pt, de, nl...). */
export async function wikitextManyLang(titles, lang = 'en', { fetchImpl = globalThis.fetch, pausa = 3500, log = () => {} } = {}) {
  const api = `https://${lang}.wikipedia.org/w/api.php`;
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const url = `${api}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(chunk.join('|'))}`;
    let data = null;
    for (let attempt = 0; attempt < 8 && !data; attempt++) {
      const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) {
        const w = (Number(res.headers.get('retry-after')) || 30) * 1000 + 2000;
        log(`429 de ${lang}.wikipedia: espero ${Math.round(w / 1000)} s`); await sleep(w); continue;
      }
      data = await res.json().catch(() => null);
      if (!data) await sleep(5000);
    }
    if (data?.query) {
      const alias = new Map();
      for (const n of data.query.normalized || []) alias.set(n.from, n.to);
      for (const r of data.query.redirects || []) alias.set(r.from, r.to);
      const byTitle = new Map((data.query.pages || []).filter((p) => !p.missing && p.revisions)
        .map((p) => [p.title, p.revisions[0].slots.main.content]));
      for (const t of chunk) {
        let final = t; for (let k = 0; k < 3 && alias.has(final); k++) final = alias.get(final);
        if (byTitle.has(final)) out.set(t, { title: final, text: byTitle.get(final) });
      }
    }
    if (i + 50 < titles.length) await sleep(pausa);
  }
  return out;
}

/** Búsqueda (CirrusSearch) para descubrir páginas, p. ej. 'intitle:"2026–27" intitle:season hastemplate:"Football box collapsible"'. */
export async function searchTitles(query, lang = 'en', { fetchImpl = globalThis.fetch, max = 1000, pausa = 3500 } = {}) {
  const out = [];
  let offset = 0;
  while (out.length < max) {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srnamespace=0&srlimit=500&srprop=&sroffset=${offset}&srsearch=${encodeURIComponent(query)}`;
    let d = null;
    for (let attempt = 0; attempt < 8 && !d; attempt++) {
      const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 30) * 1000 + 2000); continue; }
      d = await res.json().catch(() => null);
    }
    out.push(...(d?.query?.search || []).map((s) => s.title));
    if (!d?.continue) break;
    offset = d.continue.sroffset;
    await sleep(pausa);
  }
  return out;
}

// ---------------------------------------------------------------- wikitexto -------------------

const BOX_RE = /\{\{\s*(football\s*box(?:\s*collapsible)?|footballbox(?:\s*collapsible)?|fb\s*box|partidos?|futbolbox|fu(?:ß|ss)ballspiel|futebol\s*caixa|voetbalwedstrijd)\s*[|\n]/gi;

/** Plantillas de ficha de partido con su texto completo y su posición. */
function boxBlocks(text) {
  const out = [];
  BOX_RE.lastIndex = 0;
  let m;
  while ((m = BOX_RE.exec(text))) {
    let depth = 0, i = m.index;
    for (; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
      else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) break; }
    }
    out.push({ pos: m.index, block: text.slice(m.index, i + 1) });
    BOX_RE.lastIndex = i;
  }
  return out;
}

/** Parámetros |clave=valor (respeta plantillas y enlaces anidados). Claves en minúscula. */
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
    if (k > 0) p[x.slice(0, k).trim().toLowerCase()] = x.slice(k + 1).trim();
  }
  return p;
}

const pick = (p, keys) => { for (const k of keys) if (p[k] !== undefined && p[k] !== '') return p[k]; return ''; };

/** Nombre visible de un equipo: [[A|B]] -> B, sin banderas, negritas ni etiquetas. */
export function cleanTeam(s = '') {
  let t = String(s);
  for (let k = 0; k < 3; k++) t = t.replace(/\{\{\s*(?:flagicon|fb|bandera|flag|fbaicon|bandera2)[^{}]*\}\}/gi, '');
  t = t.replace(/\{\{\s*(?:nowrap|nobr|sin negrita|small)\s*\|([^{}]*)\}\}/gi, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/'''?/g, '').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return t;
}

const linkTarget = (s = '') => { const m = /\[\[([^\]|#]+)/.exec(s); return m ? m[1].trim() : null; };

/** Marcador "2–1", "2:1", "[[...|2–1]]", "{{score link|..|2–1}}"; además el descanso "(1:0)" si viene. */
function parseScore(raw = '') {
  const s = String(raw).replace(/\[\[[^\]]*\|([^\]]*)\]\]/g, '$1').replace(/\{\{\s*sin negrita\s*\|([^{}]*)\}\}/gi, '$1')
    .replace(/\{\{\s*score\s*link\s*\|[^{}|]*\|([^{}]*)\}\}/gi, '$1');
  const m = /(\d{1,2})\s*[–\-−:—]\s*(\d{1,2})/.exec(s);
  if (!m) return null;
  const rest = s.slice(m.index + m[0].length);
  const ht = /\(\s*(\d{1,2})\s*[–\-−:—]\s*(\d{1,2})\s*\)/.exec(rest);
  return { gl: +m[1], gv: +m[2], ht: ht ? [+ht[1], +ht[2]] : null };
}

const MIN_RE = /^(\d{1,3})\s*['’′]?\s*(?:\+\s*(\d{1,2}))?\s*['’′]?$/;
// {{goal}}, {{gol}}, gol en propia puerta y penalti; NO las tandas de penaltis ({{pengoal}}, {{pengol}}, {{penmiss}}).
const GOAL_TPL = /^(goal|goals|gol|gól|og|o\.g\.|own goal|owngoal|ogol|golencontra|gol en contra|autogol|penalty goal|pengoal90|doelpunt|tor)$/i;

/** Minutos de una celda de goleadores. 45+2 -> 45 (1ª parte), 90+3 -> 90. */
export function minutesFrom(cell = '') {
  let s = String(cell).replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
  const mins = [];
  // Plantillas de la más interna a la más externa.
  for (let guard = 0; guard < 200; guard++) {
    const m = /\{\{([^{}]*)\}\}/.exec(s);
    if (!m) break;
    const parts = m[1].split('|').map((x) => x.trim());
    if (GOAL_TPL.test(parts[0])) {
      for (const x of parts.slice(1)) {
        const mm = MIN_RE.exec(x.replace(/^\s*\d+\s*=\s*/, ''));
        if (mm) mins.push(+mm[1]);
      }
    }
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
  }
  // Formato sin plantilla: "Smith 23', 45+1'" (y "23' (p)").
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
  const re = /(?<![\d+])(\d{1,3})\s*(?:['’′]\s*)?(?:\+\s*(\d{1,2}))?\s*['’′]/g;
  let m;
  while ((m = re.exec(s))) mins.push(+m[1]);
  return mins.filter((x) => x >= 1 && x <= 130);
}

/** Fecha a AAAA-MM-DD cuando se puede (para no contar dos veces el mismo partido). */
function normDate(raw = '') {
  const s = String(raw);
  const sd = /\{\{\s*(?:start date|dts|fecha|date)\s*(?:\|[a-z]+=[^|}]*)*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(s);
  if (sd) return `${sd[1]}-${sd[2].padStart(2, '0')}-${sd[3].padStart(2, '0')}`;
  const txt = cleanTeam(s);
  const MES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    ene: 1, abr: 4, ago: 8, dic: 12, fev: 2, mai: 5, set: 9, out: 10, dez: 12, okt: 10, mrt: 3, mei: 5, mär: 3, dez_: 12 };
  const iso = (y, mo, d) => `${y || '????'}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let m = /(\d{1,2})\s*(?:de\s+)?([a-zäé]{3})[a-zé]*\.?(?:\s*(?:de\s+)?(\d{4}))?/i.exec(txt);
  if (m && MES[m[2].toLowerCase()]) return iso(m[3], MES[m[2].toLowerCase()], m[1]);
  m = /([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i.exec(txt);
  if (m && MES[m[1].toLowerCase()]) return iso(m[3], MES[m[1].toLowerCase()], m[2]);
  m = /(\d{4})-(\d{2})-(\d{2})/.exec(txt);
  if (m) return iso(m[1], m[2], m[3]);
  return txt.slice(0, 40) || null;
}

function headings(text) {
  const out = [];
  const re = /^(={2,6})\s*(.+?)\s*\1\s*$/gm;
  let m;
  while ((m = re.exec(text))) out.push({ pos: m.index, nivel: m[1].length, titulo: cleanTeam(m[2]) });
  return out;
}

/**
 * Partidos con minutos de gol de un wikitexto.
 * Devuelve [{local, visitante, gl, gv, minutosLocal, minutosVisitante, htLocal, htVisitante,
 *            completo, fecha, seccion, enlaceLocal, enlaceVisitante}].
 * `completo` = los minutos leídos cuadran con el marcador (solo esos sirven para estadísticas).
 */
export function parseGoalMinutes(text = '') {
  const clean = String(text).replace(/<!--[\s\S]*?-->/g, '');
  const heads = headings(clean);
  const out = [];
  for (const { pos, block } of boxBlocks(clean)) {
    const p = params(block);
    const t1 = pick(p, ['team1', 'local', 'home', 'time1', 'equipo1', 'heim', 'thuis']);
    const t2 = pick(p, ['team2', 'visita', 'visitante', 'away', 'time2', 'equipo2', 'gast', 'uit']);
    const sc = parseScore(pick(p, ['score', 'resultado', 'placar', 'result', 'ergebnis', 'uitslag']));
    if (!t1 || !t2 || !sc) continue;
    const ml = minutesFrom(pick(p, ['goals1', 'goleslocal', 'goles1', 'gols1', 'golslocal', 'tore1', 'doelpunten1']));
    const mv = minutesFrom(pick(p, ['goals2', 'golesvisita', 'golesvisitante', 'goles2', 'gols2', 'golsvisitante', 'tore2', 'doelpunten2']));
    const sorted = (a) => a.sort((x, y) => x - y);
    const htL = ml.filter((x) => x <= 45).length, htV = mv.filter((x) => x <= 45).length;
    let completo = ml.length === sc.gl && mv.length === sc.gv;
    // Si la ficha trae el descanso explícito (p. ej. "2:1 (1:0)") tiene que coincidir.
    if (completo && sc.ht && (sc.ht[0] !== htL || sc.ht[1] !== htV)) completo = false;
    // Ruta de encabezados (jerárquica) en la que está la ficha.
    const stack = [];
    for (const h of heads) { if (h.pos > pos) break; while (stack.length && stack.at(-1).nivel >= h.nivel) stack.pop(); stack.push(h); }
    out.push({
      local: cleanTeam(t1), visitante: cleanTeam(t2), gl: sc.gl, gv: sc.gv,
      minutosLocal: sorted(ml), minutosVisitante: sorted(mv), htLocal: htL, htVisitante: htV, completo,
      fecha: normDate(pick(p, ['date', 'fecha', 'data', 'datum'])),
      seccion: stack.map((h) => h.titulo).join(' > '),
      ronda: cleanTeam(pick(p, ['round', 'ronda', 'rodada', 'jornada', 'fase', 'runde', 'speelronde'])),
      eliminatoria: !!(pick(p, ['aet', 'penaltyscore', 'penalties1', 'penaltis1', 'resultado penalti', 'global', 'aggregatescore', 'aggregate']) || /a\.?e\.?t|pr[oó]rroga|penalt|pen\.\)/i.test(pick(p, ['score', 'resultado', 'placar', 'result']))),
      enlaceLocal: linkTarget(t1), enlaceVisitante: linkTarget(t2),
    });
  }
  return out;
}

export const tramoDe = (min) => (min <= 15 ? '0-15' : min <= 30 ? '16-30' : min <= 45 ? '31-45+' : min <= 60 ? '46-60' : min <= 75 ? '61-75' : '76-90+');

/**
 * Perfil por equipo con los partidos completos:
 * Map(equipo -> {pj, pctGol1T, gf1T, gc1T, gf2T, gc2T, tramos:{'0-15':n,...}}).
 * gf1T/gc1T/gf2T/gc2T son goles por partido; pctGol1T = % de partidos con algún gol (de
 * cualquiera de los dos) antes del descanso; tramos = goles (a favor + en contra) por tramo.
 */
export function minuteProfiles(matches) {
  const acc = new Map();
  const get = (n) => {
    if (!acc.has(n)) acc.set(n, { pj: 0, con1T: 0, gf1: 0, gc1: 0, gf2: 0, gc2: 0, tramos: Object.fromEntries(TRAMOS.map((t) => [t, 0])),
      tramosAFavor: Object.fromEntries(TRAMOS.map((t) => [t, 0])), tramosEnContra: Object.fromEntries(TRAMOS.map((t) => [t, 0])) });
    return acc.get(n);
  };
  for (const m of matches) {
    if (m.completo === false) continue;
    const sides = [[m.local, m.minutosLocal, m.minutosVisitante], [m.visitante, m.minutosVisitante, m.minutosLocal]];
    const gol1T = m.minutosLocal.some((x) => x <= 45) || m.minutosVisitante.some((x) => x <= 45);
    for (const [name, fav, con] of sides) {
      const t = get(name);
      t.pj++; if (gol1T) t.con1T++;
      for (const x of fav) { if (x <= 45) t.gf1++; else t.gf2++; t.tramos[tramoDe(x)]++; t.tramosAFavor[tramoDe(x)]++; }
      for (const x of con) { if (x <= 45) t.gc1++; else t.gc2++; t.tramos[tramoDe(x)]++; t.tramosEnContra[tramoDe(x)]++; }
    }
  }
  const out = new Map();
  const r2 = (x) => Math.round(x * 100) / 100;
  for (const [n, t] of acc) {
    out.set(n, { pj: t.pj, pctGol1T: Math.round((t.con1T / t.pj) * 100), gf1T: r2(t.gf1 / t.pj), gc1T: r2(t.gc1 / t.pj),
      gf2T: r2(t.gf2 / t.pj), gc2T: r2(t.gc2 / t.pj), tramos: t.tramos, tramosAFavor: t.tramosAFavor, tramosEnContra: t.tramosEnContra });
  }
  return out;
}

// ---------------------------------------------------------------- ligas -----------------------

const STOP = new Set(['fc', 'f', 'c', 'afc', 'a', 'sc', 'cf', 'ac', 'fk', 'bk', 'il', 'if', 'ik', 'cd', 'ca', 'ec', 'fbc', 'club', 'the',
  'futebol', 'clube', 'esporte', 'toppfotball', 'fotball', 'calcio', 'sv', 'vv', 'bv', 'jc', 'de', 'do', 'da', 'del', 'cfc', 'sk', 'tsv', 'vfl', 'vfb', 'fsv', 'us', 'ss', 'as', 'ud', 'rcd', 'sd']);
export function normTeam(s = '') {
  return cleanTeam(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).join(' ');
}

// ¿Encajan los tokens cortos en los largos? Admite prefijos ("utd" ~ "united") e iniciales ("ct" ~ "caledonian thistle").
const isSubseq = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
const RESERVA = new Set(['ii', 'iii', '2', 'b', 'c', 'u19', 'u21', 'u23', 'jong', 'reserves', 'reserve', 'academy', 'women', 'w', 'femenino', 'feminino', 'sub']);
function tokensFit(short, long) {
  // Un filial (II, B, Jong, U23...) o un equipo femenino no es el primer equipo.
  if (long.some((w) => RESERVA.has(w) && !short.includes(w))) return false;
  let j = 0;
  for (const w of short) {
    let ok = false;
    for (let k = j; k < long.length && !ok; k++) {
      if (long[k] === w || (w.length >= 3 && (long[k].startsWith(w) || (w.length <= 4 && w.length < long[k].length && long[k][0] === w[0] && isSubseq(w, long[k]))))) { j = k + 1; ok = true; break; }
      if (w.length >= 2 && w.length <= 4 && k + w.length <= long.length && long.slice(k, k + w.length).map((x) => x[0]).join('') === w) { j = k + w.length; ok = true; }
    }
    if (!ok) return false;
  }
  return true;
}

/** Devuelve una función (nombre, enlace...) -> nombre canónico de la clasificación, o null si no es de la liga. */
export function teamMatcher(nombres) {
  const list = nombres.map((n) => ({ n, k: normTeam(n).split(' ').filter(Boolean) })).filter((x) => x.k.length);
  return (...cands) => {
    for (const raw of cands.filter(Boolean)) {
      const k = normTeam(raw).split(' ').filter(Boolean);
      if (!k.length) continue;
      const c = k.join('');
      let hit = list.filter((x) => x.k.join('') === c);
      if (hit.length !== 1) hit = list.filter((x) => (x.k.length < k.length ? tokensFit(x.k, k) : x.k.length > k.length ? tokensFit(k, x.k) : tokensFit(k, x.k) || tokensFit(x.k, k)));
      if (hit.length > 1) { const ex = hit.filter((x) => x.k.length === k.length); if (ex.length === 1) hit = ex; }
      if (hit.length === 1) return hit[0].n;
    }
    return null;
  };
}

/** "2026–27 Raith Rovers F.C. season" -> "Raith Rovers F.C." (null si no es página de temporada de club). */
export function clubDeTitulo(title = '') {
  const m = /^\d{4}(?:[–\-]\d{2,4})?\s+(.+?)\s+season(?:\s*\(.*\))?$/i.exec(title.trim());
  return m ? m[1] : null;
}
const FEMENINO = /\bwomen|w\.f\.c\.|\bwfc\b|femen|feminino|femení|lionesses|\(women\)|frauen|vrouwen|\bfall season/i;

// Secciones que no son liga regular.
const NO_LIGA = /friendl|group stage|fase de grupos|pre-?season|amistos|testsp|\bcup\b|copa|pokal|trophy|shield|beker|ta[cç]a|coupe|coppa|play-?offs?\b|liguilla|knockout|\bfinals?\b|champions league|europa|conference league|libertadores|sudamericana|concacaf|leagues cup|estadual|paulista|carioca|mineiro|gaúcho|catarinense|pernambucano|cearense|baiano|goiano|paranaense|copinha|tournament|torneio|super ?cup|supercopa/i;

// Rondas de eliminatoria (playoffs dentro de una sección "liga").
const RONDA_KO = /semi|quarter|round of \d|wild ?card|elimination|eliminat|cuartos|octavos|repechaje|reducido|promotion|relegation|ascenso|descenso|conference final|\bleg\b|\bida\b|\bvuelta\b/i;

/** Junta los partidos de todas las páginas de una liga, filtra por equipos de la clasificación y quita duplicados. */
export function leagueMatches(pages, { nombres = null } = {}) {
  const match = nombres?.length ? teamMatcher(nombres) : null;
  const best = new Map();
  for (const { title, text } of pages) {
    const club = clubDeTitulo(title);
    if (match && club && (FEMENINO.test(title) || !match(club))) continue; // solo páginas de clubes de la liga
    const propio = match && club ? match(club) : null;
    for (const m of parseGoalMinutes(text)) {
      let { local, visitante } = m;
      if (match) {
        if (NO_LIGA.test(m.seccion) || NO_LIGA.test(m.ronda) || RONDA_KO.test(m.ronda) || m.eliminatoria) continue;
        local = match(m.local, m.enlaceLocal); visitante = match(m.visitante, m.enlaceVisitante);
        if (!local || !visitante || local === visitante) continue;
        if (propio && local !== propio && visitante !== propio) continue;
      }
      const k = `${local}|${visitante}|${/^[\d?]{4}-\d\d-\d\d$/.test(m.fecha || '') ? m.fecha.slice(5) : m.fecha}`;
      const x = { ...m, local, visitante, pagina: title };
      const prev = best.get(k);
      if (!prev || (!prev.completo && x.completo)) best.set(k, x);
    }
  }
  // Mismo cruce y marcador con fechas escritas de otra forma: se queda uno.
  const seen = new Map();
  for (const m of best.values()) {
    const k = `${m.local}|${m.visitante}|${m.gl}-${m.gv}|${m.minutosLocal.join(',')}|${m.minutosVisitante.join(',')}`;
    if (!seen.has(k) || (m.completo && !seen.get(k).completo)) seen.set(k, m);
  }
  return [...seen.values()];
}

/** Nombres de equipos de una página de temporada: clasificación (biblioteca.mjs) o, si no la entiende, los name_XXX de {{#invoke:Sports table}}. */
export function teamNames(text = '') {
  // Solo clasificaciones fuera de secciones de copa / playoffs (p. ej. los grupos de la USL Cup).
  const clean = String(text).replace(/<!--[\s\S]*?-->/g, '');
  const heads = headings(clean);
  const segs = [];
  const stack = [];
  let start = 0, path = '';
  for (const h of heads) {
    segs.push([clean.slice(start, h.pos), path]);
    while (stack.length && stack.at(-1).nivel >= h.nivel) stack.pop();
    stack.push(h); path = stack.map((x) => x.titulo).join(' > '); start = h.pos;
  }
  segs.push([clean.slice(start), path]);
  const liga = segs.filter(([, pth]) => !NO_LIGA.test(pth)).map(([t]) => t).join('\n');
  const out = new Set(parseStandings(liga).flatMap((x) => x.equipos.map((e) => e.nombre)));
  if (!out.size) {
    const re = /\{\{\s*#invoke:\s*sports table\s*\|/gi;
    let m;
    while ((m = re.exec(liga))) {
      let depth = 0, i = m.index;
      for (; i < liga.length - 1; i++) {
        if (liga[i] === '{' && liga[i + 1] === '{') { depth++; i++; }
        else if (liga[i] === '}' && liga[i + 1] === '}') { depth--; i++; if (depth === 0) break; }
      }
      const p = params(liga.slice(m.index, i + 1));
      for (const [k, v] of Object.entries(p)) if (/^name_/.test(k) && cleanTeam(v)) out.add(cleanTeam(v));
    }
  }
  return [...out];
}

export async function buildMinutesLibrary(fuentes = FUENTES_MINUTOS, temporadas = TEMPORADAS_MINUTOS, { fetchImpl, log = () => {} } = {}) {
  const porLang = new Map();
  const need = (lang, t) => { if (!porLang.has(lang)) porLang.set(lang, new Set()); porLang.get(lang).add(t); };
  for (const [, t, lang = 'en'] of fuentes) need(lang, t);
  for (const [t, lang = 'en'] of Object.values(temporadas)) need(lang, t);
  const pages = new Map();
  for (const [lang, set] of porLang) {
    const got = await wikitextManyLang([...set], lang, { fetchImpl, log });
    for (const [t, v] of got) pages.set(`${lang}:${t}`, v);
    // Clasificaciones transcluidas desde plantillas.
    const tpl = new Map();
    for (const [t] of Object.values(temporadas).filter(([, l = 'en']) => l === lang)) {
      const p = got.get(t);
      if (p && !teamNames(p.text).length) for (const x of tableTemplates(p.text)) tpl.set(x.startsWith('Template:') ? x : `Template:${x}`, t);
    }
    if (tpl.size) {
      await sleep(3500);
      const tp = await wikitextManyLang([...tpl.keys()], lang, { fetchImpl, log });
      for (const [x, t] of tpl) { const v = tp.get(x); if (v) pages.get(`${lang}:${t}`).text += '\n' + v.text; }
    }
    await sleep(3500);
  }
  const ligas = [];
  const grupos = new Map();
  for (const [liga, t, lang = 'en'] of fuentes) { if (!grupos.has(liga)) grupos.set(liga, []); grupos.get(liga).push([t, lang]); }
  for (const [liga, lista] of grupos) {
    const temp = temporadas[liga];
    let nombres = null;
    if (temp) {
      const sp = pages.get(`${temp[1] || 'en'}:${temp[0]}`);
      nombres = sp ? teamNames(sp.text) : [];
      if (!nombres.length) { log(`${liga}: sin clasificación en ${temp[0]}, se omite`); continue; }
    }
    const srcPages = lista.map(([t, lang]) => pages.get(`${lang}:${t}`)).filter(Boolean);
    const all = leagueMatches(srcPages, { nombres });
    const ok = all.filter((m) => m.completo);
    if (!ok.length) { log(`${liga}: 0 partidos con minutos`); continue; }
    const prof = minuteProfiles(ok);
    const gol1T = ok.filter((m) => m.htLocal + m.htVisitante > 0).length;
    const goles = ok.reduce((s, m) => s + m.gl + m.gv, 0);
    const goles1T = ok.reduce((s, m) => s + m.htLocal + m.htVisitante, 0);
    const tramos = Object.fromEntries(TRAMOS.map((x) => [x, 0]));
    for (const m of ok) for (const x of [...m.minutosLocal, ...m.minutosVisitante]) tramos[tramoDe(x)]++;
    ligas.push({
      liga, temporada: temp ? temp[0] : srcPages.map((p) => p.title).join(' / '),
      fuente: lista.filter(([t, lang]) => pages.has(`${lang}:${t}`))
        .map(([t, lang]) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pages.get(`${lang}:${t}`).title.replace(/ /g, '_'))}`),
      partidosConMinutos: ok.length, partidosSinMinutos: all.length - ok.length,
      pctGol1T: Math.round((gol1T / ok.length) * 100), golesPorPartido: +(goles / ok.length).toFixed(2),
      goles1TPorPartido: +(goles1T / ok.length).toFixed(2), tramos,
      equipos: [...prof].map(([nombre, v]) => ({ nombre, ...v }))
        .sort((a, b) => b.pj - a.pj || b.pctGol1T - a.pctGol1T),
    });
    log(`${liga}: ${ok.length} partidos con minutos (${all.length - ok.length} incompletos), ${ligas.at(-1).pctGol1T}% con gol en la 1ª parte`);
  }
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas };
}

if (process.argv[1] && process.argv[1].endsWith('minutos.mjs')) {
  const file = process.argv[2] || new URL('../data/biblioteca-minutos.json', import.meta.url).pathname;
  buildMinutesLibrary(FUENTES_MINUTOS, TEMPORADAS_MINUTOS, { log: (m) => console.log(m) }).then((lib) => {
    fs.mkdirSync(file.replace(/\/[^/]*$/, '') || '.', { recursive: true });
    fs.writeFileSync(file, JSON.stringify(lib, null, 1));
    console.log(`Minutos guardados: ${lib.ligas.length} ligas -> ${file}`);
  });
}
