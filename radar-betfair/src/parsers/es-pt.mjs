// Parser de páginas de temporada de Wikipedia en español y portugués (también vale para inglés).
// Las Wikipedias es/pt casi no usan {{#invoke:Sports table}}: usan tablas wiki ({| ... |}),
// {{Tabla de posiciones equipo}}, {{#invoke:Football table}} (parámetros en español),
// cajas {{Partido}}/{{Partidos}}, listas de partidos por jornada y matrices de resultados.
// parseEsPt(text, lang) -> { standings: [{seccion, equipos:[{nombre,pj,g,e,p,gf,gc}]}],
//                            matches: [{local, visitante, gl, gv, ht?: [h, a]}] }

// ---------- utilidades de wikitexto ----------

/** Recorre el texto y devuelve los bloques {{...}} de primer nivel que empiezan en `start`. */
function blockAt(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) return text.slice(start, i + 1); }
  }
  return text.slice(start);
}

/** Plantillas cuyo nombre cumple `nameRe` (p. ej. /^Partidos?$/i), con su texto completo y posición. */
export function templates(text, nameRe) {
  const out = [];
  const re = /\{\{\s*([^{}|\n]+?)\s*(?=[|}\n])/g;
  let m;
  while ((m = re.exec(text))) {
    if (!nameRe.test(m[1].trim())) continue;
    const block = blockAt(text, m.index);
    out.push({ name: m[1].trim(), block, index: m.index });
    re.lastIndex = m.index + block.length;
  }
  return out;
}

/** Divide por `sep` respetando [[...]] y {{...}}. */
function splitTop(s, sep) {
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth > 0) { depth--; cur += two; i++; continue; }
    if (depth === 0 && s.startsWith(sep, i)) { parts.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += s[i];
  }
  parts.push(cur);
  return parts;
}

/** Parámetros con nombre de una plantilla ({{X|a=1|b=2}} -> {a:'1', b:'2'}), sin comentarios. */
export function tplParams(block) {
  const body = block.replace(/<!--[\s\S]*?-->/g, '').replace(/^\{\{/, '').replace(/\}\}$/, '');
  const parts = splitTop(body, '|');
  const p = {};
  const pos = [];
  for (const x of parts.slice(1)) {
    const k = x.indexOf('=');
    const key = k > 0 ? x.slice(0, k).trim() : '';
    if (k > 0 && /^[\wÀ-ÿ\s.-]+$/.test(key)) p[key] = x.slice(k + 1).trim();
    else pos.push(x.trim());
  }
  p._pos = pos;
  return p;
}

// Plantillas que solo aportan decoración (banderas, goles, tarjetas, notas...): se eliminan.
const DROP_TPL = /^(bandera2?|band|flag(icon|bdr|deco)?|#invoke:flag|bra[bm]?|esd|gol|goal|autogol|og|pengol|penfallo|pengoal|penmiss|ama|yel|expulsado|sent off|red|refn|efn|efn-lr|nota|listaref|cita[ \w]*|cite[ \w]*|citar[ \w]*|ref|nwb|·|!|clear|edad|age|fecha|start date|dts|etiqueta imagen pequeña|small image|location map~|mapa de localización~|wayback|1downarrow|1uparrow|subió|bajó|salió|entró|tooltip)$/i;
// Plantillas cuyo primer parámetro es el texto visible.
const FIRST_TPL = /^(nowrap|small|smaller|sin negrita|centrar|center|abbr|abreviatura|abreviación|abreviacion|lang|nobold|resize|big|color|font|span|sortname|fb|fb-rt|fb a team|fb a2 team|futebol|auf|team|nts|sort)$/i;

/** Texto visible de una celda o nombre (quita refs, enlaces, imágenes, plantillas, negritas). */
export function cleanText(s = '') {
  let t = String(s)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>/]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ');
  // Plantillas, de dentro hacia fuera.
  for (let guard = 0; guard < 8 && /\{\{/.test(t); guard++) {
    t = t.replace(/\{\{([^{}]*)\}\}/g, (all, inner) => {
      const parts = splitTop(inner, '|').map((x) => x.trim());
      const name = parts[0].trim();
      if (DROP_TPL.test(name) || /^#/.test(name)) return '';
      // {{Futebol América-MG}} / {{Futebol|América-MG}} -> América-MG
      const fut = /^(futebol|fútbol|football|fb)\s+(.+)$/i.exec(name);
      if (fut) return fut[2];
      if (parts.length === 1) return /^[A-Z]{3}$/.test(name) ? '' : name; // {{COL}} {{ECU}}: banderas
      const args = parts.slice(1).filter((x) => !/^[\w-]+\s*=/.test(x));
      if (FIRST_TPL.test(name)) return args[0] ?? '';
      return args[args.length - 1] ?? '';
    });
  }
  t = t
    .replace(/\[\[(?:Archivo|File|Imagen|Image|Arquivo|Ficheiro):[^\]]*(?:\[\[[^\]]*\]\][^\]]*)*\]\]/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:[^\s\]]+\s*([^\]]*)\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

/** Nombre de equipo limpio: sin marcadores de clasificación ((C), (A), (D)...) ni asteriscos. */
export function cleanTeam(s = '') {
  return cleanText(s)
    .replace(/\s*\((?:[A-Z]|C|P|R|Q|X|Y|Z|D|A|O|T)\)\s*$/g, '')
    .replace(/\s*\(\*+\)\s*$/g, '')
    .replace(/^[\s↑↓▲▼*–-]+|[\s↑↓▲▼*]+$/g, '')
    .trim();
}

const num = (v) => { const n = parseInt(String(v ?? '').replace(/[−–]/g, '-').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : null; };

/** Encabezado (== ... ==) más cercano antes de `index`. */
function headingIndex(text) {
  const hs = [];
  const re = /^(={2,6})\s*(.+?)\s*\1\s*$/gm;
  let m;
  while ((m = re.exec(text))) hs.push({ index: m.index, level: m[1].length, title: cleanText(m[2]) });
  const GENERIC = /^(tabla|tabela|clasificaci[oó]n|classifica[cç][aã]o|posiciones|standings|table|league table|resultados|tabla de posiciones|tabla general|todos contra todos|fase regular)\b/i;
  return (index) => {
    let k = -1;
    for (let i = 0; i < hs.length && hs[i].index < index; i++) k = i;
    if (k < 0) return '';
    let title = hs[k].title, level = hs[k].level;
    // "Zona A / Tabla de posiciones final" en vez de solo "Tabla de posiciones final".
    for (let i = k - 1; i >= 0 && GENERIC.test(title.split(' / ')[0]); i--) {
      if (hs[i].level < level) { title = `${hs[i].title} / ${title}`; level = hs[i].level; }
    }
    return title;
  };
}

// ---------- marcadores ----------

/** "2 - 1", "2–1", "3:1 (2:1)" -> {gl, gv, ht?}. `colon` permite ":" (cajas Partido). */
export function parseScore(raw, { colon = false } = {}) {
  const s = cleanText(raw).replace(/\s*\((?:v\.d\.|pr\.|t\.e\.|a\.e\.t\.|aet|pen\.?)[^)]*\)/gi, '').trim();
  const sep = colon ? '[-–−:]' : '[-–−]';
  const m = new RegExp(`^(\\d{1,2})\\s*${sep}\\s*(\\d{1,2})(?:\\s*\\((\\d{1,2})\\s*${sep}\\s*(\\d{1,2})\\))?(?:\\s*\\(.*\\))?\\s*(?:\\*+|[a-z]\\.?)?$`, 'i').exec(s);
  if (!m) return null;
  const out = { gl: +m[1], gv: +m[2] };
  if (m[3] !== undefined) out.ht = [+m[3], +m[4]];
  return out;
}

// ---------- tablas wiki ----------

/** Todas las tablas {| ... |} (las anidadas por separado, sacadas de su tabla madre). */
export function wikitables(text) {
  const lines = text.split('\n');
  const out = [];
  const stack = [];
  let offset = 0;
  for (const line of lines) {
    const tr = line.trim();
    if (tr.startsWith('{|')) stack.push({ index: offset, lines: [line] });
    else if (stack.length) {
      stack[stack.length - 1].lines.push(line);
      if (tr.startsWith('|}')) {
        const t = stack.pop();
        out.push({ index: t.index, src: t.lines.join('\n') });
        if (stack.length) stack[stack.length - 1].lines.push('<!--tabla anidada-->');
      }
    }
    offset += line.length + 1;
  }
  return out;
}

const ATTR_RE = /^\s*(?:[\w-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s|"']+)\s*)+$/;

/** Filas de una tabla wiki: [{header:bool, cells:[{text, raw}]}], resolviendo rowspan/colspan. */
export function tableRows(src) {
  const body = src.split('\n').slice(1);
  const rows = [];
  let cur = null;
  let last = null;
  const newRow = () => { cur = []; rows.push(cur); last = null; };
  for (const line of body) {
    const tr = line.replace(/^\s+/, '');
    if (tr.startsWith('|}')) break;
    if (tr.startsWith('|+')) continue;
    if (tr.startsWith('|-')) { newRow(); continue; }
    if (tr.startsWith('!') || tr.startsWith('|')) {
      if (!cur) newRow();
      const header = tr.startsWith('!');
      const content = tr.slice(1);
      const pieces = header ? splitTop(content, '!!').flatMap((x) => splitTop(x, '||')) : splitTop(content, '||');
      for (const piece of pieces) {
        let attrs = '', raw = piece;
        const parts = splitTop(piece, '|');
        if (parts.length > 1 && ATTR_RE.test(parts[0])) { attrs = parts[0]; raw = parts.slice(1).join('|'); }
        const rs = /rowspan\s*=\s*"?(\d+)/i.exec(attrs), cs = /colspan\s*=\s*"?(\d+)/i.exec(attrs);
        last = { header, raw, attrs, rowspan: rs ? +rs[1] : 1, colspan: cs ? +cs[1] : 1 };
        cur.push(last);
      }
    } else if (last) last.raw += '\n' + line;
  }
  // Rejilla con rowspan/colspan.
  const grid = [];
  const pending = []; // pending[col] = {cell, left}
  for (const r of rows.filter((x) => x.length)) {
    const out = [];
    let col = 0;
    const take = () => { while (pending[col] && pending[col].left > 0) { out.push({ ...pending[col].cell, spanned: true }); pending[col].left--; col++; } };
    for (const c of r) {
      take();
      for (let k = 0; k < c.colspan; k++) {
        const cell = { header: c.header, raw: c.raw, text: cleanText(c.raw), colspan: c.colspan, first: k === 0 };
        out.push(cell);
        if (c.rowspan > 1) pending[col] = { cell, left: c.rowspan - 1 };
        col++;
      }
    }
    take();
    grid.push({ header: out.length > 0 && out.every((c) => c.header), cells: out });
  }
  return grid;
}

// Etiquetas de columnas de clasificación por idioma.
function colKey(label, lang) {
  const l = cleanText(label).toLowerCase().replace(/[.\s°º]/g, '');
  if (/^(equipos?|clubs?|clubes|time|times|clube|equipe|team|club)$/.test(l)) return 'team';
  if (/^(pj|jj|pld|jogos|partidosjugados)$/.test(l)) return 'pj';
  if (l === 'j') return 'pj';
  if (l === 'p' && lang === 'en') return 'pj';
  if (/^(pg|g|jg|w|v|vit|ganados)$/.test(l)) return 'g';
  if (/^(pe|e|je|emp|empatados)$/.test(l)) return 'e';
  if (l === 'd') return lang === 'pt' ? 'p' : 'e';
  if (/^(pp|jp|l|der|perdidos)$/.test(l)) return 'p';
  if (l === 'p' && lang !== 'en') return 'p';
  if (/^(gf|gp|gm|f|golesafavor|golsprò|golspró)$/.test(l)) return 'gf';
  if (/^(gc|ge|ga|gcontra|golesencontra|golscontra|a)$/.test(l)) return 'gc';
  if (/^(pts|pt|puntos|pontos|points)$/.test(l)) return 'pts';
  if (/^(dif|dg|sg|gd|\+\/-|±)$/.test(l)) return 'dg';
  if (/^(pos|posición|posicao|posição|#|pos\.)$/.test(l)) return 'pos';
  return null;
}

function standingsFromTable(rows, lang) {
  // La fila de encabezado con más columnas reconocidas.
  let best = null;
  rows.forEach((r, i) => {
    if (!r.cells.some((c) => c.header)) return;
    const keys = r.cells.map((c) => (c.header ? colKey(c.raw, lang) : null));
    const score = new Set(keys.filter(Boolean)).size;
    if (!best || score > best.score) best = { i, keys, score };
  });
  if (!best) return null;
  const k = best.keys;
  const idx = (name) => k.indexOf(name);
  if (idx('g') < 0 || idx('e') < 0 || idx('p') < 0 || idx('gf') < 0 || idx('gc') < 0) return null;
  let teamCol = idx('team');
  const equipos = [];
  for (const r of rows.slice(best.i + 1)) {
    if (r.header && !r.cells.some((c) => /\d/.test(c.text))) continue;
    const c = r.cells;
    if (c.length < k.length - 1) continue;
    let tc = teamCol;
    if (tc < 0) tc = c.findIndex((x, j) => j !== idx('pos') && x.text && !/^[\d.\sº°]+$/.test(x.text));
    if (tc < 0 || !c[tc]) continue;
    const nombre = cleanTeam(c[tc].raw);
    const vals = Object.fromEntries(['pj', 'g', 'e', 'p', 'gf', 'gc'].map((n) => [n, idx(n) >= 0 && c[idx(n)] ? num(c[idx(n)].text) : null]));
    if (!nombre || /^\d+$/.test(nombre) || [vals.g, vals.e, vals.p, vals.gf, vals.gc].some((v) => v === null)) continue;
    const pj = vals.g + vals.e + vals.p;
    if (vals.pj !== null && vals.pj !== pj) continue; // fila incoherente (o tabla que no es de clasificación)
    equipos.push({ nombre, pj, g: vals.g, e: vals.e, p: vals.p, gf: vals.gf, gc: vals.gc });
  }
  return equipos.length >= 3 ? equipos : null;
}

/** ¿Celda con nombre de equipo? (texto no numérico, no vacío, no marcador). */
const isTeamCell = (c) => c && c.text && c.text.length > 1 && !/^[\d\s\-–:.,/()]+$/.test(c.text) && !parseScore(c.raw)
  && !/^(vs\.?|v|x|-|–|libre|descansa|local|visitante|resultado|estadio|fecha|hora)$/i.test(c.text);
// Fecha sola ("4 de abril", "30 de maio"); ojo: "2 de Mayo" o "9 de Octubre" también son clubes.
const MONTH_RE = /\b\d{1,2}\s*(de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;

// Tablas de jugadores (hat-tricks, goleadores) o de récords: no son listas de partidos.
const NOT_FIXTURES = /\b(jugador|jogador|player|goleadores?|artilheiros?|artilharia|scorer|hat-?tricks?|récords?|recordes?|asistencia|público|attendance)\b/i;
const TWO_LEG = /\b(global|agregado|agg|ida|vuelta|volta|1st leg|2nd leg|placar agregado)\b/i;

function matchesFromTable(rows) {
  const headerText = rows.filter((r) => r.cells.some((c) => c.header)).map((r) => r.cells.map((c) => c.text).join(' ')).join(' ');
  if (TWO_LEG.test(headerText) || NOT_FIXTURES.test(headerText)) return [];
  const out = [];
  // 1) Matriz de resultados: la primera fila de encabezado tiene códigos de equipo y cada fila un equipo.
  const hdr = rows.find((r) => r.cells.filter((c) => c.header).length >= 4);
  const dataRows = rows.filter((r) => r !== hdr && r.cells.length > 2);
  const scoreRows = dataRows.filter((r) => r.cells.filter((c) => !c.spanned && parseScore(c.raw)).length >= 3);
  if (hdr && scoreRows.length >= 3 && scoreRows.length >= dataRows.length * 0.5) {
    const n = hdr.cells.length - 1;
    const teams = dataRows.map((r) => cleanTeam(r.cells[0].raw));
    if (dataRows.length === n && teams.every(Boolean)) {
      // La diagonal debe estar vacía o marcada (—, X, ...): confirma que columna k = equipo k.
      const diagOk = dataRows.filter((r, i) => !parseScore(r.cells[i + 1]?.raw || '')).length >= n * 0.8;
      if (diagOk) {
        dataRows.forEach((r, i) => {
          r.cells.slice(1).forEach((c, j) => {
            if (j === i) return;
            const sc = parseScore(c.raw);
            if (sc) out.push({ local: teams[i], visitante: teams[j], ...sc, matriz: true });
          });
        });
        return out;
      }
    }
    return [];
  }
  // 2) Lista de partidos con columna "Resultado" en el encabezado: allí se admite "2:1".
  const RES = /^(resultado|marcador|placar|score|result|res\.?)$/i;
  let resCol = -1;
  for (const r of rows) {
    if (r.cells.some((c) => c.header)) {
      const j = r.cells.findIndex((c) => c.header && RES.test(c.text));
      if (j > 0) { resCol = j; continue; }
    }
    if (r.header || resCol < 0) continue;
    const c = r.cells;
    const sc = c[resCol] && !c[resCol].spanned && parseScore(c[resCol].raw, { colon: true });
    if (sc && isTeamCell(c[resCol - 1]) && isTeamCell(c[resCol + 1])) {
      out.push({ local: cleanTeam(c[resCol - 1].raw), visitante: cleanTeam(c[resCol + 1].raw), ...sc });
      r.usado = true;
    }
  }
  // 3) Lista de partidos sin encabezado útil: ... | Local | marcador | Visitante | ...
  //    (se descartan columnas de fecha: en tablas de récords "Equipo | 6–0 | 14 de junho").
  let labels = [];
  for (const r of rows) {
    if (r.cells.some((c) => c.header)) { labels = r.cells.map((c) => (c.header ? c.text : '')); continue; }
    if (r.usado) continue;
    const isDateCol = (j) => /^(fecha|data|date|día|dia|dias?)$/i.test(labels[j] || '');
    const c = r.cells;
    const idxs = c.map((x, i) => (!x.spanned && parseScore(x.raw) ? i : -1)).filter((i) => i >= 0);
    if (idxs.length !== 1) continue;
    const i = idxs[0];
    if (!isTeamCell(c[i - 1]) || !isTeamCell(c[i + 1]) || isDateCol(i - 1) || isDateCol(i + 1)) continue;
    if (!labels.length && (MONTH_RE.test(c[i + 1].text) && /^\d/.test(c[i + 1].text))) continue;
    out.push({ local: cleanTeam(c[i - 1].raw), visitante: cleanTeam(c[i + 1].raw), ...parseScore(c[i].raw) });
  }
  return out;
}

// ---------- plantillas ----------

/** {{#invoke:Sports table}} (en/pt) y {{#invoke:Football table}} (es, parámetros en español o inglés). */
function moduleStandings(text, at) {
  const out = [];
  for (const { block, index } of templates(text, /^#invoke:\s*(sports|football) table$/i)) {
    const p = tplParams(block);
    const order = (p.team_order || p.orden_equipo || p.orden_equipos || p.default_order || '').split(',').map((s) => s.trim()).filter(Boolean);
    const numbered = Object.keys(p).map((k) => /^(?:team|equipo)(\d+)$/.exec(k)).filter(Boolean)
      .sort((a, b) => a[1] - b[1]).map((m) => p[m[0]].trim()).filter(Boolean);
    const codes = order.length ? order : numbered.length ? numbered
      : [...new Set(Object.keys(p).map((k) => /^(?:ganados|win)_(.+)$/.exec(k)?.[1]).filter(Boolean))]
        .sort((a, b) => (num(p[`win_${b}`] ?? p[`ganados_${b}`]) ?? 0) - (num(p[`win_${a}`] ?? p[`ganados_${a}`]) ?? 0));
    const g = (pre, c) => num(p[`${pre}_${c}`]);
    const equipos = [];
    for (const c of codes) {
      const w = g('ganados', c) ?? g('win', c), l = g('perdidos', c) ?? g('loss', c);
      // MLS Next Pro (style=WL OT): los empates se deciden por penaltis (OTwin/OTloss) = empate a los 90'.
      const ot = g('OTwin', c) !== null || g('OTloss', c) !== null ? (g('OTwin', c) ?? 0) + (g('OTloss', c) ?? 0) : null;
      const d = g('empates', c) ?? g('draw', c) ?? ot;
      if (w === null || d === null || l === null) continue;
      equipos.push({ nombre: cleanTeam(p[`nombre_${c}`] || p[`name_${c}`] || c), pj: w + d + l, g: w, e: d, p: l,
        gf: g('gf', c) ?? 0, gc: g('gc', c) ?? g('ga', c) ?? 0 });
    }
    if (equipos.length >= 3) out.push({ seccion: cleanText(p.section || p.title || p.titulo || '') || at(index), equipos, index });
  }
  return out;
}

/** {{Tabla de posiciones inicio}} {{Tabla de posiciones equipo|...}}... {{Tabla de posiciones fin}}. */
function tdpStandings(text, at) {
  const out = [];
  let group = null;
  for (const { name, block, index } of templates(text, /^tabla de posiciones (inicio|equipo|fin)$/i)) {
    const kind = name.toLowerCase().split(' ').pop();
    if (kind === 'inicio' || !group) { if (group?.equipos.length) out.push(group); group = { seccion: at(index), equipos: [], index }; }
    if (kind === 'equipo') {
      const p = tplParams(block);
      const [w, d, l] = [num(p.g), num(p.e), num(p.p)];
      if (w !== null && d !== null && l !== null) {
        group.equipos.push({ nombre: cleanTeam(p.eq || p.equipo || ''), pj: w + d + l, g: w, e: d, p: l, gf: num(p.gf) ?? 0, gc: num(p.gc) ?? 0 });
      }
    }
    if (kind === 'fin') { if (group.equipos.length) out.push(group); group = null; }
  }
  if (group?.equipos.length) out.push(group);
  return out.filter((g) => g.equipos.length >= 3);
}

/** {{#invoke:Sports results}} (en/pt): match_A_B = marcador. */
function moduleResults(text, mod = 'results') {
  const out = [];
  for (const { block } of templates(text, new RegExp(`^#invoke:\\s*sports ${mod}$`, 'i'))) {
    const p = tplParams(block);
    const names = {};
    for (const [k, v] of Object.entries(p)) { const m = /^name_(.+)$/.exec(k); if (m) names[m[1]] = cleanTeam(v); }
    for (const [k, v] of Object.entries(p)) {
      const m = /^match_(.+?)_(.+)$/.exec(k);
      const sc = m && parseScore(v);
      if (sc) out.push({ local: names[m[1]] || m[1], visitante: names[m[2]] || m[2], ...sc });
    }
  }
  return out;
}

/** Cajas de partido: {{Partido}}/{{Partidos}} (es), {{Football box}} (en), {{Futebol box}} (pt). */
function boxResults(text) {
  const out = [];
  for (const { block } of templates(text, /^(partidos?|#invoke:\s*football box(?: collapsible)?|football ?box(?: collapsible)?|futebol box|jogo)$/i)) {
    const p = tplParams(block);
    const local = p.local ?? p.team1 ?? p.mandante ?? p.time1;
    const visit = p.visita ?? p.visitante ?? p.team2 ?? p.visitante ?? p.time2;
    const sc = parseScore(p.resultado ?? p.score ?? p.placar ?? '', { colon: true });
    if (!local || !visit || !sc) continue;
    const m = { local: cleanTeam(local), visitante: cleanTeam(visit), ...sc };
    if (m.local && m.visitante) out.push(m);
  }
  return out;
}

// ---------- entrada principal ----------

export function parseEsPt(text, lang = 'es') {
  const at = headingIndex(text);
  const standings = [...moduleStandings(text, at), ...tdpStandings(text, at)];
  const matriz = [], lista = [];
  for (const t of wikitables(text)) {
    const rows = tableRows(t.src);
    const eq = standingsFromTable(rows, lang);
    if (eq) { standings.push({ seccion: at(t.index), equipos: eq, index: t.index }); continue; }
    for (const m of matchesFromTable(rows)) (m.matriz ? matriz : lista).push(m);
  }
  const sources = [moduleResults(text, 'results'), moduleResults(text, 'table'), boxResults(text), matriz.map(({ matriz: _, ...m }) => m), lista];
  standings.sort((a, b) => a.index - b.index);
  // Un mismo partido puede venir de varias fuentes (matriz + lista por jornada + caja):
  // cada marcador cuenta tantas veces como aparezca en la fuente que más veces lo trae.
  const best = new Map();
  for (const src of sources) {
    const cnt = new Map();
    for (const m of src) {
      if (!m.local || !m.visitante || m.local === m.visitante) continue;
      const k = `${m.local}|${m.visitante}|${m.gl}|${m.gv}`;
      const e = cnt.get(k) || { m, n: 0 };
      e.n++; cnt.set(k, e);
    }
    for (const [k, e] of cnt) if (!best.has(k) || best.get(k).n < e.n) best.set(k, e);
  }
  const matches = [];
  for (const { m, n } of best.values()) for (let i = 0; i < n; i++) matches.push({ ...m });
  return { standings: standings.map(({ seccion, equipos }) => ({ seccion, equipos })), matches };
}
