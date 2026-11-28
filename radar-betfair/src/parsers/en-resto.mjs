// Parser complementario para páginas de temporada de en.wikipedia (ligas del resto de Europa, Australia, Japón, Corea).
// Cubre lo que el parser base de biblioteca.mjs no lee:
//  - Resultados con varias vueltas: |match1_A_B=, |match2_A_B= (ligas a 3-4 vueltas: Estonia, Croacia, Hungría...).
//  - Equipos declarados como |team1=A |team2=B, o solo con |name_X= (auto_generate_standings), sin |team_order=.
//  - Nombres con plantillas anidadas ({{nowrap|[[X|Y]]}}, {{efn|...}}, <ref>) que el limpiador base deja como "Y]]".
//  - Mismo código de equipo con nombres distintos en la tabla y en los resultados (se unifica por código).
//  - Fases (temporada regular + play-off): un equipo que sale en varias tablas se queda con la de más partidos.
// Salida: { standings: [{seccion, equipos:[{nombre,pj,g,e,p,gf,gc}]}], matches: [{local,visitante,gl,gv}] }
import { buildLeague } from '../biblioteca.mjs';

/** Bloques {{#invoke:<módulo>|...}} completos. */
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

/** |clave=valor de un bloque, respetando plantillas y enlaces anidados. */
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

const DROP_TPL = /^\s*(efn|refn|ref|note|notelist|cn|citation needed|flagicon|flag icon|flagdeco|sup|small|abbr|tooltip|nbsp|·|•)\b/i;

/** Limpia un nombre de equipo: notas, referencias, plantillas y enlaces. */
export function cleanName(s = '') {
  let t = String(s)
    .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<sup[\s\S]*?<\/sup>/gi, '');
  const links = (x) => x.replace(/\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/g, '$1');
  t = links(t);
  // Plantillas de dentro hacia fuera: las de notas se borran, el resto deja su último parámetro.
  for (let k = 0; k < 10 && /\{\{/.test(t); k++) {
    t = t.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      if (DROP_TPL.test(inner)) return '';
      const parts = inner.split('|').filter((x) => !/^\s*\w+\s*=/.test(x));
      return parts.length > 1 ? parts[parts.length - 1] : '';
    });
  }
  t = links(t).replace(/\{\{|\}\}|\[\[|\]\]/g, '').replace(/<[^>]+>/g, '').replace(/'''?/g, '');
  return t.replace(/&nbsp;/g, ' ').replace(/\s*\((?:[A-Z]|C|P|R|Q)\)\s*$/g, '').replace(/\s+/g, ' ').trim();
}

const num = (v) => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : 0; };

/** Marcador "2–1" al principio del valor (descarta fechas, "a", "TBD", celdas vacías). */
export function score(v) {
  const t = String(v ?? '')
    .replace(/<ref[\s\S]*?<\/ref>|<ref[^>]*\/>/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[(?:https?:)?\/\/\S+\s+([^\]]*)\]/g, '$1')
    .replace(/\{\{\s*(?:score link|sort)[^|{}]*\|(?:[^|{}]*\|)*?([^|{}]*\d\s*[–\-−]\s*\d[^|{}]*)\}\}/gi, '$1');
  const m = /^\s*(?:'''?)?\s*(\d{1,2})\s*[–\-−]\s*(\d{1,2})(?!\d)/.exec(t);
  return m ? [+m[1], +m[2]] : null;
}

/** Códigos de equipo declarados en un bloque. */
function codesOf(p) {
  const order = (p.team_order || p.default_order || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (order.length) return order;
  const teams = Object.keys(p).map((k) => /^team(\d+)$/.exec(k)).filter(Boolean)
    .sort((a, b) => a[1] - b[1]).map((m) => p[m[0]].trim()).filter(Boolean);
  if (teams.length) return teams;
  // Sin lista explícita (p. ej. auto_generate_standings=y): el orden de los |name_X=.
  return Object.keys(p).map((k) => /^name_(.+)$/.exec(k)?.[1]).filter(Boolean);
}

/** Partidos de un bloque: |match_A_B= y |matchN_A_B= (N = vuelta). */
function matchesOf(p, codes) {
  const known = new Set(codes);
  const out = [];
  for (const [k, v] of Object.entries(p)) {
    const m = /^match(\d*)_(.+)$/.exec(k);
    if (!m) continue;
    // Separa "A_B" probando cada "_" hasta dar con dos códigos conocidos (los códigos pueden llevar "_").
    let pair = null;
    const rest = m[2];
    for (let i = rest.indexOf('_'); i > 0; i = rest.indexOf('_', i + 1)) {
      const a = rest.slice(0, i), b = rest.slice(i + 1);
      if (known.has(a) && known.has(b)) { pair = [a, b]; break; }
    }
    if (!pair) continue; // p. ej. match_A_B_note
    const s = score(v);
    if (s) out.push({ leg: m[1] || '1', h: pair[0], a: pair[1], gl: s[0], gv: s[1] });
  }
  return out;
}

export function parseResto(text) {
  const blocks = [
    ...invokeBlocks(text, 'Sports table').map((b) => ({ tipo: 'table', p: params(b) })),
    ...invokeBlocks(text, 'Sports results').map((b) => ({ tipo: 'results', p: params(b) })),
  ];
  // Nombres por código, dentro de cada bloque (los códigos se repiten entre grupos). Un bloque de resultados
  // usa los nombres de la clasificación con la que más códigos comparte (suelen escribirse distinto).
  const namesOf = (p) => {
    const n = {};
    for (const [k, v] of Object.entries(p)) { const m = /^name_(.+)$/.exec(k); if (m) { const c = cleanName(v); if (c) n[m[1]] = c; } }
    return n;
  };
  for (const b of blocks) { b.codes = codesOf(b.p); b.names = namesOf(b.p); }
  const tables = blocks.filter((b) => b.tipo === 'table');
  for (const b of blocks.filter((x) => x.tipo === 'results')) {
    let best = null, bestN = 0;
    for (const t of tables) {
      const set = new Set(t.codes);
      const n = b.codes.filter((c) => set.has(c)).length;
      if (n > bestN) { best = t; bestN = n; }
    }
    if (best && bestN >= Math.min(4, b.codes.length)) b.names = { ...b.names, ...best.names };
  }

  const standings = [];
  const seen = new Set();
  const matches = [];
  for (const b of blocks) {
    const codes = b.codes;
    if (codes.length < 4) continue;
    const nm = (c) => b.names[c] || c;
    const ms = matchesOf(b.p, [...new Set([...codes, ...Object.keys(b.names)])]);
    for (const x of ms) {
      const key = `${x.leg}|${x.h}|${x.a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push({ local: nm(x.h), visitante: nm(x.a), gl: x.gl, gv: x.gv });
    }
    if (b.tipo !== 'table') continue;
    const p = b.p;
    const hasWDL = codes.some((c) => (p[`win_${c}`] ?? '') !== '');
    let equipos;
    if (hasWDL) {
      equipos = codes.map((c) => {
        const g = num(p[`win_${c}`]), e = num(p[`draw_${c}`]), l = num(p[`loss_${c}`]);
        return { nombre: nm(c), pj: g + e + l, g, e, p: l, gf: num(p[`gf_${c}`]), gc: num(p[`ga_${c}`]), ajuste: num(p[`adjust_points_${c}`]) };
      });
    } else {
      const acc = Object.fromEntries(codes.map((c) => [c, { nombre: nm(c), pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, ajuste: 0 }]));
      for (const x of ms) {
        const h = acc[x.h], a = acc[x.a];
        h.pj++; a.pj++; h.gf += x.gl; h.gc += x.gv; a.gf += x.gv; a.gc += x.gl;
        if (x.gl > x.gv) { h.g++; a.p++; } else if (x.gl < x.gv) { a.g++; h.p++; } else { h.e++; a.e++; }
      }
      equipos = Object.values(acc);
    }
    equipos.forEach((t) => { t.pts = t.g * 3 + t.e + t.ajuste; delete t.ajuste; });
    equipos.sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf);
    equipos.forEach((t, i) => { t.pos = i + 1; });
    standings.push({ seccion: cleanName(p.section || p.title || ''), equipos });
  }
  return { standings, matches };
}

const esc = (s) => String(s).replace(/[|=]/g, ' ').replace(/[{}[\]]/g, '');

/**
 * Liga con el mismo formato que buildLeague (y construida con buildLeague): la clasificación se le pasa
 * como bloques Sports table ya limpios (un equipo en varias fases se queda con la tabla de más partidos)
 * y las estadísticas de partidos se calculan con todos los resultados, incluidas las vueltas 2, 3 y 4.
 */
export function buildLeagueResto(liga, title, text, { lang = 'en' } = {}) {
  const { standings, matches } = parseResto(text);
  const best = new Map();
  standings.forEach((s, si) => s.equipos.forEach((e) => {
    const cur = best.get(e.nombre);
    if (!cur || e.pj > cur.e.pj) best.set(e.nombre, { si, e });
  }));
  let synthetic = '';
  standings.forEach((s, si) => {
    const eq = s.equipos.filter((e) => best.get(e.nombre)?.si === si);
    if (!eq.length) return;
    const lines = eq.map((e, i) => `|name_T${i}=${esc(e.nombre)}|win_T${i}=${e.g}|draw_T${i}=${e.e}|loss_T${i}=${e.p}|gf_T${i}=${e.gf}|ga_T${i}=${e.gc}`);
    // parseStandings descarta tablas de menos de 4 equipos: se rellena con códigos sin partidos (se filtran después).
    const codes = eq.map((_, i) => `T${i}`);
    while (codes.length < 4) codes.push(`PAD${codes.length}`);
    synthetic += `{{#invoke:Sports table|main|section=${esc(s.seccion)}|team_order=${codes.join(',')}\n${lines.join('\n')}}}\n`;
  });
  const league = buildLeague(liga, title, synthetic);
  league.equipos = league.equipos.filter((e) => !/^PAD\d$/.test(e.nombre));
  if (lang !== 'en') league.fuente = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  if (!matches.length) return league;

  const byName = new Map(league.equipos.map((e) => [e.nombre, e]));
  const acc = new Map();
  const get = (n) => {
    if (!acc.has(n)) acc.set(n, { casa: { pj: 0, gf: 0, gc: 0 }, fuera: { pj: 0, gf: 0, gc: 0 }, pj: 0, over25: 0, ambos: 0, sinMarcar: 0, porteriaCero: 0, cero: 0 });
    return acc.get(n);
  };
  for (const m of matches) {
    const h = get(m.local), a = get(m.visitante);
    h.casa.pj++; h.casa.gf += m.gl; h.casa.gc += m.gv;
    a.fuera.pj++; a.fuera.gf += m.gv; a.fuera.gc += m.gl;
    for (const [t, gf, gc] of [[h, m.gl, m.gv], [a, m.gv, m.gl]]) {
      t.pj++; if (gf + gc > 2) t.over25++; if (gf > 0 && gc > 0) t.ambos++;
      if (gf === 0) t.sinMarcar++; if (gc === 0) t.porteriaCero++; if (gf + gc === 0) t.cero++;
    }
  }
  for (const [n, r] of acc) {
    let e = byName.get(n);
    if (!e) {
      // Equipo sin clasificación (página sin tabla): perfil solo con sus resultados.
      const gf = r.casa.gf + r.fuera.gf, gc = r.casa.gc + r.fuera.gc;
      e = { nombre: n, grupo: null, pos: null, pj: r.pj, g: 0, e: 0, p: 0, gf, gc, golesPorPartido: +((gf + gc) / r.pj).toFixed(2) };
      league.equipos.push(e);
    }
    const pc = (x) => Math.round((x / r.pj) * 100);
    Object.assign(e, { casa: r.casa, fuera: r.fuera, pctMas25: pc(r.over25), pctAmbosMarcan: pc(r.ambos),
      pctSinMarcar: pc(r.sinMarcar), pctPorteriaCero: pc(r.porteriaCero), pct00: pc(r.cero) });
  }
  const goals = matches.reduce((s, m) => s + m.gl + m.gv, 0);
  Object.assign(league, {
    partidos: matches.length, golesPorPartido: +(goals / matches.length).toFixed(2),
    pctMas25: Math.round((matches.filter((m) => m.gl + m.gv > 2).length / matches.length) * 100),
    pct00: Math.round((matches.filter((m) => m.gl + m.gv === 0).length / matches.length) * 100),
    conResultados: true,
  });
  return league;
}
