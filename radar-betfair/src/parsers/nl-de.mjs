// Parser de páginas de temporada de Wikipedia en neerlandés y alemán (y en inglés como respaldo).
//  - de: {{Fußballtabelle/Kopf}} + {{Fußballtabelle/Zeile|Rang=|S=|U=|N=|ET=|GT=|Verein=}} y
//        "Kreuztabelle" como wikitable (fila = local, columna = visitante, celdas "2:1").
//  - nl/en: {{#invoke:Sports table|...}} y {{#invoke:Sports results|...}} (también con team1=..teamN=
//        en lugar de team_order) y, si hubiera, matrices de resultados en wikitable ("2–1").
// Datos de Wikipedia (CC BY-SA 4.0).

const cleanName = (s = '') => String(s)
  .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\{\{\s*(?:FN|FNZ|Anker|nowrap|small)\s*\|[^{}]*\}\}/gi, (m) => (/^\{\{\s*(?:nowrap|small)/i.test(m) ? m.replace(/^\{\{[^|]*\|/, '').replace(/\}\}$/, '') : ''))
  .replace(/\{\{[^{}]*\|([^{}|]+)\}\}/g, '$1')
  .replace(/\{\{[^{}]*\}\}/g, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
  .replace(/<[^>]+>/g, ' ').replace(/'''?/g, '').replace(/&nbsp;/g, ' ')
  .replace(/\s*\((?:[A-Z]{1,2}|N|M|P|R|Q|C|A|TV|Ab|Auf)\)\s*/g, ' ')
  .replace(/\s+/g, ' ').trim();

const num = (v) => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : 0; };

/** Bloques {{Nombre ...}} completos (con plantillas anidadas). */
function templateBlocks(text, nameRe) {
  const out = [];
  const re = new RegExp(`\\{\\{\\s*${nameRe}\\s*(?=[|}])`, 'gi');
  let m;
  while ((m = re.exec(text))) {
    let depth = 0, i = m.index;
    for (; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
      else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) break; }
    }
    out.push({ index: m.index, block: text.slice(m.index, i + 1) });
    re.lastIndex = i + 1;
  }
  return out;
}

/** Parámetros |clave=valor de una plantilla (respeta plantillas y enlaces anidados). */
function params(block) {
  const body = block.replace(/^\{\{[^|}]*\|?/, '').replace(/\}\}$/, '');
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

/** Encabezados (== x ==) con su posición, para saber a qué sección pertenece cada tabla. */
function headings(text) {
  const out = [];
  const re = /^(={2,6})\s*(.+?)\s*\1\s*$/gm;
  let m;
  while ((m = re.exec(text))) out.push({ index: m.index, level: m[1].length, title: cleanName(m[2]) });
  return out;
}

function sectionAt(hs, index) {
  // Nombre compuesto por los encabezados abiertos en esa posición, sin los genéricos ("Tabelle", "Stand"...).
  const path = [];
  for (const h of hs) {
    if (h.index > index) break;
    while (path.length && path[path.length - 1].level >= h.level) path.pop();
    path.push(h);
  }
  const parts = path.filter((h) => h.level >= 2 && !GENERIC.test(h.title)).map((h) => h.title);
  return parts.slice(-2).join(' – ');
}

const GENERIC = /^(tabelle|abschlusstabelle|stand|klassement|eindstand|league table|table|standings|kreuztabelle|ergebnisse|uitslagen|programma\/uitslagen|results|grunddurchgang|hinrunde|rückrunde|vor-\/rückrunde|saison|regular season|statistik|statistiken|league tables?|.*\bstandings|stand na \d+.*)$|leistungsstufe/i;

/** Recorta el texto de la sección cuyo encabezado contiene `heading` (hasta el siguiente del mismo nivel o superior). */
export function sliceSection(text, heading) {
  if (!heading) return text;
  const hs = headings(text);
  const i = hs.findIndex((h) => h.title.toLowerCase().includes(heading.toLowerCase()));
  if (i < 0) return '';
  const end = hs.slice(i + 1).find((h) => h.level <= hs[i].level);
  return text.slice(hs[i].index, end ? end.index : text.length);
}

// ---------- de: Fußballtabelle ----------
function fussballtabellen(text) {
  const hs = headings(text);
  const tables = [];
  let cur = null;
  const re = /\{\{\s*Fußballtabelle\/(Kopf|Zeile|Ende)\b/gi;
  const blocks = templateBlocks(text, 'Fußballtabelle\\/(?:Kopf|Zeile|Ende)');
  for (const { index, block } of blocks) {
    re.lastIndex = 0;
    const kind = (re.exec(block)?.[1] || '').toLowerCase();
    if (kind === 'kopf') { cur = { seccion: sectionAt(hs, index), equipos: [] }; tables.push(cur); continue; }
    if (kind === 'ende') { cur = null; continue; }
    const p = params(block);
    if (p.S === undefined || p.U === undefined || p.N === undefined) continue;
    if (!cur) { cur = { seccion: sectionAt(hs, index), equipos: [] }; tables.push(cur); }
    const g = num(p.S), e = num(p.U), l = num(p.N);
    cur.equipos.push({ nombre: cleanName(p.Verein), pos: num(p.Rang) || cur.equipos.length + 1, pj: g + e + l, g, e, p: l, gf: num(p.ET), gc: num(p.GT) });
  }
  return tables.filter((t) => t.equipos.length >= 4);
}

// ---------- wikitables (Kreuztabelle / matriz de resultados) ----------
function wikitables(text) {
  const out = [];
  const re = /^\{\|/gm;
  let m;
  while ((m = re.exec(text))) {
    let depth = 0, i = m.index;
    const lines = text.slice(m.index).split('\n');
    let len = 0;
    for (const line of lines) {
      len += line.length + 1;
      if (/^\s*\{\|/.test(line)) depth++;
      else if (/^\s*\|\}/.test(line)) { depth--; if (depth === 0) break; }
    }
    i = m.index + len;
    out.push({ index: m.index, body: text.slice(m.index, i) });
    re.lastIndex = i;
  }
  return out;
}

/** Celdas de una fila (líneas que empiezan por | o !, separadas por || o !!). */
function rowCells(rowText) {
  const cells = [];
  for (const raw of rowText.split('\n')) {
    const line = raw.replace(/<!--[\s\S]*?-->/g, '').trimEnd();
    if (!/^[|!]/.test(line) || /^\|[-}+]/.test(line) || /^\{\|/.test(line)) continue;
    const header = line[0] === '!';
    const body = line.slice(1);
    for (const c of splitTop(body, header ? ['!!', '||'] : ['||'])) cells.push({ header, raw: stripAttr(c) });
  }
  return cells;
}

/** Divide por separador fuera de [[ ]] y {{ }}. */
function splitTop(s, seps) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[' || two === '{{') { depth++; cur += two; i++; continue; }
    if ((two === ']]' || two === '}}') && depth > 0) { depth--; cur += two; i++; continue; }
    if (depth === 0 && seps.includes(two)) { out.push(cur); cur = ''; i++; continue; }
    cur += s[i];
  }
  out.push(cur);
  return out;
}

/** Quita el prefijo de atributos de una celda: 'style="..." | contenido'. */
function stripAttr(c) {
  let depth = 0;
  for (let i = 0; i < c.length; i++) {
    const two = c.slice(i, i + 2);
    if (two === '[[' || two === '{{') { depth++; i++; continue; }
    if ((two === ']]' || two === '}}') && depth > 0) { depth--; i++; continue; }
    if (depth === 0 && c[i] === '|') {
      const attr = c.slice(0, i);
      if (/^\s*(?:[a-z-]+\s*=\s*("[^"]*"|'[^']*'|[^\s|]+)\s*)+$/i.test(attr) || /^\s*(?:style|class|rowspan|colspan|align|bgcolor)\b/i.test(attr)) return c.slice(i + 1).trim();
      return c.trim();
    }
  }
  return c.trim();
}

/** Nombre de equipo de una celda de cabecera o de fila (texto del enlace o alt del escudo). */
function cellTeam(raw) {
  const s = raw.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  const file = /\[\[(?:Datei|File|Bestand|Image|Bild|Afbeelding):[^\]]*\|([^|\]]+)\]\]\s*$/i.exec(s.trim());
  const rest = s.replace(/\[\[(?:Datei|File|Bestand|Image|Bild|Afbeelding):[^\]]*\]\]/gi, '').trim();
  const name = cleanName(rest);
  if (name) return name;
  return file && !/^\d+(x\d+)?px$/i.test(file[1].trim()) ? cleanName(file[1]) : '';
}

const SCORE_RE = /(?<![\d.\/])(\d{1,2})\s*[:–\-−]\s*(\d{1,2})(?![\d.\/])/g;
function cellScores(raw) {
  const s = raw.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\[(?:https?:)?\/\/\S+\s+([^\]]*)\]/g, '$1')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ');
  return [...s.matchAll(SCORE_RE)].map((x) => [+x[1], +x[2]]);
}

/** Matriz de resultados: filas = local; columnas = visitante en el mismo orden (diagonal vacía). */
function crossTables(text) {
  const hs = headings(text);
  const out = [];
  for (const { index, body } of wikitables(text)) {
    const rows = body.split(/\n\|-[^\n]*/).map(rowCells).filter((r) => r.length);
    if (rows.length < 5) continue;
    const head = rows[0];
    const data = rows.slice(1).filter((r) => r.length >= 4 && cellTeam(r[0].raw));
    const n = data.length;
    if (n < 4) continue;
    const homeNames = data.map((r) => cellTeam(r[0].raw));
    if (homeNames.some((x) => !x)) continue;
    // ¿Es de verdad una matriz? Casi todas las filas con n columnas (o n-1 si falta la última) y marcadores.
    const widths = data.map((r) => r.length - 1);
    if (widths.filter((w) => w === n || w === n - 1).length < n * 0.8) continue;
    const colNames = head.slice(head.length - n).map((c) => cellTeam(c.raw));
    const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
    const cols = colNames.map(norm).filter(Boolean);
    const overlap = homeNames.map(norm).filter((h) => cols.some((c) => c === h || c.includes(h) || h.includes(c))).length;
    const diagOk = data.every((r, i) => { const c = r[i + 1]; return !c || !cellScores(c.raw).length; });
    const diagEmpty = data.filter((r, i) => r[i + 1] && /^[\s\-–—•x×']*$/.test(cleanName(r[i + 1].raw))).length >= n * 0.8;
    // Cabecera con nombres: deben coincidir con los de las filas; cabecera solo con escudos: diagonal vacía.
    if (cols.length >= n * 0.5 ? overlap < n * 0.5 : !diagEmpty) continue;
    const away = diagOk ? homeNames : colNames;
    const matches = [];
    let scoreCells = 0;
    data.forEach((r, i) => {
      r.slice(1, n + 1).forEach((c, j) => {
        if (j === i && diagOk) return;
        const sc = cellScores(c.raw);
        if (sc.length) scoreCells++;
        for (const [gl, gv] of sc) if (away[j]) matches.push({ local: homeNames[i], visitante: away[j], gl, gv });
      });
    });
    // Una matriz real tiene marcadores repartidos por muchas filas (descarta tablas de goleadores, etc.).
    if (scoreCells < n || head.length < n - 1) continue;
    out.push({ seccion: sectionAt(hs, index), matches });
  }
  return out;
}

// ---------- Sports table / Sports results (en, nl) ----------
function namesOf(p) {
  const names = {};
  for (const [k, v] of Object.entries(p)) { const m = /^name_(.+)$/.exec(k); if (m) names[m[1]] = cleanName(v); }
  return names;
}

function orderOf(p) {
  let order = (p.team_order || p.default_order || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (order.length < 4) {
    order = Object.entries(p).map(([k, v]) => [/^team(\d+)$/.exec(k.trim()), v.trim()]).filter(([m, v]) => m && v)
      .sort((a, b) => +a[0][1] - +b[0][1]).map(([, v]) => v);
  }
  return order;
}

function sportsMatches(p, names) {
  const out = [];
  for (const [k, v] of Object.entries(p)) {
    const m = /^match_(.+?)_(.+)$/.exec(k);
    if (!m || /(^|_)note$/i.test(m[2]) || /^note/i.test(m[2])) continue;
    const s = /(\d+)\s*[–\-−]\s*(\d+)/.exec(String(v).replace(/\[\[[^\]]*\|([^\]]*)\]\]/g, '$1').replace(/\[\S+\s+([^\]]*)\]/g, '$1'));
    if (!s) continue;
    out.push({ local: names[m[1]] || m[1], visitante: names[m[2]] || m[2], gl: +s[1], gv: +s[2] });
  }
  return out;
}

function sportsStandings(text) {
  const hs = headings(text);
  const tables = [];
  for (const { index, block } of templateBlocks(text, '#invoke:\\s*Sports table')) {
    const p = params(block);
    const order = orderOf(p);
    if (order.length < 4) continue;
    const names = namesOf(p);
    const hasWDL = order.some((c) => p[`win_${c}`] !== undefined && p[`win_${c}`] !== '');
    let teams;
    if (hasWDL) {
      teams = order.map((c) => {
        const g = num(p[`win_${c}`]), e = num(p[`draw_${c}`]), l = num(p[`loss_${c}`]);
        return { nombre: names[c] || c, pj: g + e + l, g, e, p: l, gf: num(p[`gf_${c}`]), gc: num(p[`ga_${c}`]) };
      });
    } else {
      const acc = Object.fromEntries(order.map((c) => [c, { nombre: names[c] || c, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 }]));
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
    teams.forEach((t, i) => { t.pos = i + 1; });
    const own = cleanName(p.section || p.title || '');
    tables.push({ seccion: own && !GENERIC.test(own) ? own : sectionAt(hs, index), equipos: teams });
  }
  return tables;
}

function sportsResults(text) {
  const out = [];
  for (const mod of ['Sports results', 'Sports table']) {
    for (const { block } of templateBlocks(text, `#invoke:\\s*${mod}`)) { const p = params(block); out.push(...sportsMatches(p, namesOf(p))); }
  }
  const seen = new Set();
  return out.filter((m) => { const k = `${m.local}|${m.visitante}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * Clasificaciones y resultados de una página de temporada.
 * @returns {{standings: {seccion:string, equipos:{nombre,pos,pj,g,e,p,gf,gc}[]}[], matches: {local,visitante,gl,gv}[]}}
 */
export function parseNlDe(text, lang = 'de') {
  const standings = [...fussballtabellen(text), ...sportsStandings(text)];
  let matches = sportsResults(text);
  // Las matrices en wikitable solo se usan si no hay módulos Sports results (evita contar dos veces).
  if (!matches.length) for (const t of crossTables(text)) matches.push(...t.matches);
  // Los nombres de la matriz pueden ser abreviados: se emparejan con los de la clasificación si es inequívoco.
  const known = [...new Set(standings.flatMap((t) => t.equipos.map((e) => e.nombre)))];
  if (known.length) {
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const cache = new Map();
    const resolve = (name) => {
      if (cache.has(name)) return cache.get(name);
      let r = name;
      if (!known.includes(name)) {
        const n = norm(name);
        const hits = known.filter((k) => { const kn = norm(k); return kn === n || kn.includes(n) || n.includes(kn); });
        if (hits.length === 1) r = hits[0];
      }
      cache.set(name, r);
      return r;
    };
    matches = matches.map((m) => ({ ...m, local: resolve(m.local), visitante: resolve(m.visitante) }));
  }
  return { standings, matches };
}

/** Misma salida que buildLeague de biblioteca.mjs, a partir de parseNlDe. */
export function buildLeagueNlDe(liga, title, text, lang = 'de') {
  const { standings, matches } = parseNlDe(text, lang);
  const teams = new Map();
  // Primera aparición de cada equipo: la tabla de la fase regular (las de play-off/periodos van después).
  for (const t of standings) for (const e of t.equipos) if (!teams.has(e.nombre)) teams.set(e.nombre, { ...e, grupo: t.seccion || null });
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
  const totalGoals = matches.length ? matches.reduce((s, m) => s + m.gl + m.gv, 0) : equipos.reduce((s, t) => s + t.gf, 0);
  const totalMatches = matches.length || equipos.reduce((s, t) => s + t.pj, 0) / 2;
  return {
    liga, temporada: title, fuente: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    partidos: Math.round(totalMatches), golesPorPartido: totalMatches ? +(totalGoals / totalMatches).toFixed(2) : null,
    pctMas25: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv > 2).length / matches.length) * 100) : null,
    pct00: matches.length ? Math.round((matches.filter((m) => m.gl + m.gv === 0).length / matches.length) * 100) : null,
    conResultados: matches.length > 0, equipos,
  };
}
