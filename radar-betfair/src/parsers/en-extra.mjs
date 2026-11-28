// Parser complementario para páginas de temporada de Wikipedia en inglés (Reino Unido e Irlanda)
// que usan variantes de {{#invoke:Sports table}} / {{#invoke:Sports results}} que el parser básico
// de biblioteca.mjs no entiende:
//  - equipos definidos con |team1=ABC|team2=DEF... en lugar de |team_order=
//  - tablas con |auto_generate_standings=yes que solo traen |name_XXX= y resultados
//  - resultados a varias vueltas: |match1_ABC_DEF=2–1 |match2_ABC_DEF=0–0 (legs=2, Escocia, Irlanda...)
//    (el parser básico deduplica por local|visitante y perdería la segunda vuelta)
// Devuelve { standings: [{seccion, equipos:[{nombre,pj,g,e,p,gf,gc}]}], matches: [{local, visitante, gl, gv}] }

const cleanName = (s = '') => s
  .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1') // enlaces antes que plantillas: {{nowrap|[[A|B]]}} -> B
  .replace(/\{\{[^{}]*\|([^{}|]+)\}\}/g, '$1')
  .replace(/<[^>]+>/g, '').replace(/'''?/g, '').replace(/\s*\((?:[A-Z]|C|P|R|Q)\)\s*$/g, '').trim();

const GENERIC = /^(league table|table|standings|regular season|results?|results table|teams|league)$/i;
function headingBefore(text, at) {
  const re = /^==\s*([^=\n]+?)\s*==\s*$/gm; // solo nivel 2
  let m, last = '';
  while ((m = re.exec(text)) && m.index < at) last = cleanName(m[1]);
  return last && !GENERIC.test(last) ? last : '';
}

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
    const b = new String(text.slice(m.index, i + 1)); b.at = m.index; out.push(b);
  }
  return out;
}

function params(block) {
  const body = block.replace(/<!--[\s\S]*?-->/g, '').replace(/^\{\{[^|]*\|/, '').replace(/\}\}$/, '');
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
    if (k > 0) p[x.slice(0, k).trim()] = x.slice(k + 1).trim();
  }
  return p;
}

const num = (v) => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : 0; };

/** Marcador de una celda: "2–1", "[[Old Firm|0–1]]", "1-1 {{efn|...}}". Fechas y aplazados -> null. */
export function score(v) {
  const s = String(v ?? '')
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{\s*(?:efn|ref|note|sfn|cn|refn|notetag)[^{}]*\}\}/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1');
  const m = /^\D{0,40}?(\d{1,2})\s*[–\-−—]\s*(\d{1,2})(?!\d)/.exec(s);
  if (!m) return null;
  if (/^\s*(?:\{\{[^|{}]*\|)?\s*\d{1,2}\s+[A-Z][a-z]{2}/.test(s)) return null; // "{{small|20 Dec}}"
  return [+m[1], +m[2]];
}

/** Orden de equipos del bloque: team_order, teamN o, en su defecto, los name_XXX. */
function orderOf(p) {
  const explicit = (p.team_order || p.default_order || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (explicit.length) return explicit;
  const numbered = Object.entries(p).map(([k, v]) => [/^team(\d+)$/.exec(k), v]).filter(([m, v]) => m && v)
    .sort((a, b) => +a[0][1] - +b[0][1]).map(([, v]) => v.trim());
  if (numbered.length) return numbered;
  return Object.keys(p).map((k) => /^name_(.+)$/.exec(k)?.[1]).filter(Boolean);
}

function namesOf(p) {
  const names = {};
  for (const [k, v] of Object.entries(p)) { const m = /^name_(.+)$/.exec(k); if (m) names[m[1]] = cleanName(v); }
  return names;
}

/** Partidos de un bloque, con número de vuelta (match_, match1_, match2_...). */
function blockMatches(p) {
  const names = namesOf(p);
  const codes = new Set([...orderOf(p), ...Object.keys(names)]);
  const out = [];
  for (const [k, v] of Object.entries(p)) {
    const m = /^match(\d*)_(.+)$/.exec(k);
    if (!m) continue;
    // Separa "ABC_DEF" probando cada "_" hasta encontrar dos códigos conocidos.
    let home = null, away = null;
    const rest = m[2];
    for (let i = rest.indexOf('_'); i > 0; i = rest.indexOf('_', i + 1)) {
      const a = rest.slice(0, i), b = rest.slice(i + 1);
      if (codes.has(a) && codes.has(b)) { home = a; away = b; break; }
    }
    if (!home) { const i = rest.indexOf('_'); if (i <= 0) continue; home = rest.slice(0, i); away = rest.slice(i + 1); }
    if (home === away) continue;
    const s = score(v);
    if (!s) continue;
    out.push({ leg: m[1] || '1', codeL: home, codeV: away, local: names[home] || home, visitante: names[away] || away, gl: s[0], gv: s[1] });
  }
  return out;
}

function tableFrom(order, names, rows) {
  const acc = Object.fromEntries(order.map((c) => [c, { nombre: names[c] || c, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 }]));
  for (const m of rows) {
    const h = acc[m.codeL], a = acc[m.codeV];
    if (!h || !a) continue;
    h.pj++; a.pj++; h.gf += m.gl; h.gc += m.gv; a.gf += m.gv; a.gc += m.gl;
    if (m.gl > m.gv) { h.g++; a.p++; } else if (m.gl < m.gv) { a.g++; h.p++; } else { h.e++; a.e++; }
  }
  return Object.values(acc);
}

export function parseExtra(text) {
  const standings = [];
  const resultMatches = [];
  const tableMatches = [];
  for (const block of invokeBlocks(text, 'Sports results')) resultMatches.push(...blockMatches(params(String(block))));
  for (const block of invokeBlocks(text, 'Sports table')) {
    const p = params(String(block));
    const order = orderOf(p);
    if (order.length < 4) continue;
    const names = namesOf(p);
    const rows = blockMatches(p);
    tableMatches.push(...rows);
    const hasWDL = order.some((c) => p[`win_${c}`] !== undefined && p[`win_${c}`] !== '');
    const equipos = hasWDL
      ? order.map((c) => {
        const g = num(p[`win_${c}`]), e = num(p[`draw_${c}`]), l = num(p[`loss_${c}`]);
        return { nombre: names[c] || c, pj: g + e + l, g, e, p: l, gf: num(p[`gf_${c}`]), gc: num(p[`ga_${c}`]) };
      })
      : tableFrom(order, names, rows);
    standings.push({ seccion: cleanName(p.section || p.title || ''), heading: headingBefore(text, block.at), equipos });
  }
  // Sin sección o con secciones repetidas (p. ej. dos "Premier Division"): se usa el título == ... == anterior.
  const count = {};
  for (const s of standings) count[s.seccion] = (count[s.seccion] || 0) + 1;
  for (const s of standings) {
    if ((!s.seccion || count[s.seccion] > 1) && s.heading) s.seccion = s.heading;
    delete s.heading;
  }
  // Los bloques de resultados mandan; de las tablas solo se añaden cruces que no aparezcan allí.
  const seenPair = new Set(resultMatches.map((m) => `${m.local}|${m.visitante}`));
  const all = [...resultMatches, ...tableMatches.filter((m) => !seenPair.has(`${m.local}|${m.visitante}`))];
  const seen = new Set();
  const matches = [];
  for (const m of all) {
    const k = `${m.leg}|${m.local}|${m.visitante}`;
    if (seen.has(k)) continue;
    seen.add(k);
    matches.push({ local: m.local, visitante: m.visitante, gl: m.gl, gv: m.gv });
  }
  return { standings, matches };
}

/** Misma forma de salida que buildLeague() de biblioteca.mjs, pero a partir de parseExtra(). */
export function buildLeagueExtra(liga, title, text, lang = 'en') {
  const { standings, matches } = parseExtra(text);
  const teams = new Map();
  for (const t of standings) {
    const sorted = t.equipos.map((e) => ({ ...e, pts: e.g * 3 + e.e }))
      .sort((a, b) => b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf);
    sorted.forEach((e, i) => teams.set(e.nombre, { ...e, pos: i + 1, grupo: t.seccion || null }));
  }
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
