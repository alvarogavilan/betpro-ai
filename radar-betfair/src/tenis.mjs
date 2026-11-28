// Biblioteca de tenis: perfiles de jugadores y jugadoras (ATP, WTA, Challenger, ITF/Futures)
// a partir de los datos abiertos de Jeff Sackmann (CC BY-NC-SA 4.0, uso personal no comercial),
// copia en Hugging Face: datasets/Aneeshers/tennis-sackmann-archive.
// Uso: node src/tenis.mjs <carpeta_con_csv> [salida.json]
import fs from 'node:fs';
import path from 'node:path';

export const BASE = 'https://huggingface.co/datasets/Aneeshers/tennis-sackmann-archive/resolve/main';
export const FICHEROS = (years) => years.flatMap((y) => [
  ['ATP', `atp/atp_matches_${y}.csv`, 'tour'], ['ATP', `atp/atp_matches_qual_chall_${y}.csv`, 'challenger'],
  ['ATP', `atp/atp_matches_futures_${y}.csv`, 'itf'], ['WTA', `wta/wta_matches_${y}.csv`, 'tour'],
  ['WTA', `wta/wta_matches_qual_itf_${y}.csv`, 'itf'],
]);

export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split(',');
  return lines.map((l) => { const v = l.split(','); return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ''])); });
}

/** Sets de un marcador "6-4 3-6 7-6(5)". Devuelve null si hubo abandono o walkover. */
export function parseScore(score = '') {
  if (!score || /RET|W\/O|DEF|ABD|unfinished/i.test(score)) return null;
  const sets = [];
  for (const s of score.trim().split(/\s+/)) {
    const m = /^(\d+)-(\d+)(?:\((\d+)\))?$/.exec(s);
    if (!m) return null;
    sets.push({ a: +m[1], b: +m[2], tb: (+m[1] === 7 && +m[2] === 6) || (+m[1] === 6 && +m[2] === 7) });
  }
  return sets.length ? sets : null;
}

const num = (x) => (x === '' || x == null ? NaN : Number(x));
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const r2 = (x) => Math.round(x * 100) / 100;

export function buildTennis(rows, { desde, hasta }) {
  const P = new Map();
  const get = (id, nombre, circuito, extra) => {
    const k = `${circuito}:${id}`;
    if (!P.has(k)) P.set(k, { id, nombre, circuito, pais: extra.ioc, mano: extra.hand, rank: null, rankFecha: '', partidos: [],
      sv: { pts: 0, in1: 0, won1: 0, won2: 0, games: 0, ace: 0, df: 0, bpF: 0, bpS: 0 }, rs: { games: 0, brk: 0 }, conStats: 0 });
    return P.get(k);
  };
  for (const r of rows) {
    const d = r.tourney_date;
    if (!d || d < desde || d > hasta) continue;
    const w = get(r.winner_id, r.winner_name, r._circuito, { ioc: r.winner_ioc, hand: r.winner_hand });
    const l = get(r.loser_id, r.loser_name, r._circuito, { ioc: r.loser_ioc, hand: r.loser_hand });
    for (const [p, rk] of [[w, r.winner_rank], [l, r.loser_rank]]) if (rk && d >= p.rankFecha) { p.rank = +rk; p.rankFecha = d; }
    const sets = parseScore(r.score);
    const bo = +r.best_of || 3;
    const base = { fecha: d, sup: r.surface || '?', nivel: r._nivel, torneo: r.tourney_name, sets, bo };
    w.partidos.push({ ...base, gano: true, rival: r.loser_name });
    l.partidos.push({ ...base, gano: false, rival: r.winner_name });
    if (r.w_svpt !== '' && r.l_svpt !== '') {
      for (const [p, o, q] of [[w, 'w_', 'l_'], [l, 'l_', 'w_']]) {
        const s = p.sv;
        s.pts += num(r[o + 'svpt']); s.in1 += num(r[o + '1stIn']); s.won1 += num(r[o + '1stWon']); s.won2 += num(r[o + '2ndWon']);
        s.games += num(r[o + 'SvGms']); s.ace += num(r[o + 'ace']); s.df += num(r[o + 'df']);
        s.bpF += num(r[o + 'bpFaced']); s.bpS += num(r[o + 'bpSaved']);
        p.rs.games += num(r[q + 'SvGms']); p.rs.brk += num(r[q + 'bpFaced']) - num(r[q + 'bpSaved']);
        p.conStats++;
      }
    }
  }
  const out = [];
  for (const p of P.values()) {
    const ms = p.partidos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (ms.length < 5) continue;
    const g = ms.filter((m) => m.gano).length;
    const sup = {};
    for (const m of ms) { const s = (sup[m.sup] ||= { pj: 0, g: 0 }); s.pj++; if (m.gano) s.g++; }
    const niveles = {};
    for (const m of ms) niveles[m.nivel] = (niveles[m.nivel] || 0) + 1;
    const full = ms.filter((m) => m.sets && m.bo === 3);
    const decider = full.filter((m) => m.sets.length === 3).length;
    const tbM = full.filter((m) => m.sets.some((s) => s.tb)).length;
    const games = full.map((m) => m.sets.reduce((a, s) => a + s.a + s.b, 0));
    const set1 = full.filter((m) => (m.gano ? m.sets[0].a > m.sets[0].b : m.sets[0].a < m.sets[0].b)).length;
    // El marcador va siempre del lado del ganador: para el perdedor, el 1er set lo ganó él si a < b.
    const s = p.sv;
    const held = s.games - (s.bpF - s.bpS);
    out.push({
      nombre: p.nombre, circuito: p.circuito, pais: p.pais, mano: p.mano, rank: p.rank,
      pj: ms.length, g, p: ms.length - g, pctVictorias: pct(g, ms.length),
      superficie: Object.fromEntries(Object.entries(sup).map(([k, v]) => [k, { pj: v.pj, pctVictorias: pct(v.g, v.pj) }])),
      niveles,
      pctTercerSet: pct(decider, full.length), pctTiebreak: pct(tbM, full.length),
      juegosPorPartido: games.length ? r2(games.reduce((a, b) => a + b, 0) / games.length) : null,
      pctGana1erSet: pct(set1, full.length),
      saque: p.conStats ? {
        partidos: p.conStats, pct1erSaque: pct(s.in1, s.pts), pctGana1er: pct(s.won1, s.in1), pctGana2o: pct(s.won2, s.pts - s.in1),
        pctJuegosGanados: pct(held, s.games), acesPorJuego: r2(s.ace / s.games), doblesPorJuego: r2(s.df / s.games), pctBreakSalvados: pct(s.bpS, s.bpF),
      } : null,
      resto: p.conStats ? { pctJuegosRotos: pct(p.rs.brk, p.rs.games) } : null,
      ultimos10: ms.slice(-10).map((m) => (m.gano ? 'G' : 'P')).join(''),
      ultimoPartido: ms.at(-1).fecha,
    });
  }
  return out.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));
}

export async function downloadTennis(dir, years, fetchImpl = globalThis.fetch) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [, f] of FICHEROS(years)) {
    const res = await fetchImpl(`${BASE}/${f}`);
    if (res.ok) fs.writeFileSync(path.join(dir, path.basename(f)), await res.text());
  }
}

export function loadRows(dir, years) {
  const rows = [];
  for (const [circuito, f, nivel] of FICHEROS(years)) {
    const file = path.join(dir, path.basename(f));
    if (!fs.existsSync(file)) continue;
    for (const r of parseCsv(fs.readFileSync(file, 'utf8'))) rows.push({ ...r, _circuito: circuito, _nivel: nivel });
  }
  return rows;
}

if (process.argv[1] && process.argv[1].endsWith('tenis.mjs')) {
  const dir = process.argv[2], out = process.argv[3] || 'tenis.json';
  const now = new Date(), y = now.getFullYear();
  const rows = loadRows(dir, [y - 1, y]);
  const hasta = rows.reduce((m, r) => (r.tourney_date > m ? r.tourney_date : m), '');
  const desde = String(Number(hasta) - 10000);
  const jugadores = buildTennis(rows, { desde, hasta });
  fs.writeFileSync(out, JSON.stringify({ generado: now.toISOString(), fuente: 'Jeff Sackmann / Tennis Abstract (CC BY-NC-SA 4.0)', desde, hasta, jugadores }));
  console.log(`${jugadores.length} jugadores, datos de ${desde} a ${hasta} -> ${out}`);
}
