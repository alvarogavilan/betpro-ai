// Biblioteca NBA desde las páginas de temporada de cada equipo en Wikipedia (CC BY-SA):
// resultados partido a partido de la fase regular y líderes de cada partido (puntos, rebotes, asistencias).
// Uso: node src/nba.mjs [salida.json]
import fs from 'node:fs';
import { wikitextMany } from './biblioteca.mjs';

export const EQUIPOS_NBA = ['Atlanta Hawks', 'Boston Celtics', 'Brooklyn Nets', 'Charlotte Hornets', 'Chicago Bulls', 'Cleveland Cavaliers',
  'Dallas Mavericks', 'Denver Nuggets', 'Detroit Pistons', 'Golden State Warriors', 'Houston Rockets', 'Indiana Pacers',
  'Los Angeles Clippers', 'Los Angeles Lakers', 'Memphis Grizzlies', 'Miami Heat', 'Milwaukee Bucks', 'Minnesota Timberwolves',
  'New Orleans Pelicans', 'New York Knicks', 'Oklahoma City Thunder', 'Orlando Magic', 'Philadelphia 76ers', 'Phoenix Suns',
  'Portland Trail Blazers', 'Sacramento Kings', 'San Antonio Spurs', 'Toronto Raptors', 'Utah Jazz', 'Washington Wizards'];

const clean = (s = '') => s.replace(/<br\s*\/?>.*$/i, '').replace(/\{\{tooltip\|[^|]*\|([^}]*)\}\}/gi, '$1')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/'''?|''/g, '').replace(/\{\{[^{}]*\}\}/g, '').trim();

/** Líderes de una celda: "[[Nikola Jokić]] (25)" o "Jokić, T. Jones (7)" -> {nombres:[...], valor}. */
export function parseLeader(cell = '') {
  const txt = clean(cell);
  const m = /^(.*)\((\d+)\)\s*$/.exec(txt);
  if (!m) return null;
  return { nombres: m[1].split(/,\s*/).map((x) => x.trim()).filter(Boolean), valor: +m[2] };
}

/** Partidos de fase regular de la página de un equipo. */
export function parseGameLog(text) {
  const i = text.search(/===\s*Regular season\s*===/i);
  if (i < 0) return [];
  let part = text.slice(i);
  const end = part.search(/===\s*(Playoffs|Play-in)/i);
  if (end > 0) part = part.slice(0, end);
  const games = [];
  for (const row of part.split(/\n\|-/).slice(1)) {
    const g = /\{\{NBA game\|[^}]*?pf=(\d+)\|pa=(\d+)(\|ot=(\d+))?/.exec(row);
    if (!g) continue;
    const cells = row.split('\n').filter((l) => l.startsWith('|')).map((l) => l.slice(1).trim());
    // cells: n, fecha, rival, NBA game, puntos, rebotes, asistencias, pabellón, balance
    const rival = cells[2] || '';
    games.push({ n: +cells[0] || null, fecha: clean(cells[1]), fuera: /^@/.test(clean(rival)), rival: clean(rival).replace(/^@\s*/, ''),
      pf: +g[1], pa: +g[2], prorroga: g[4] ? +g[4] : 0,
      puntos: parseLeader(cells[4]), rebotes: parseLeader(cells[5]), asistencias: parseLeader(cells[6]) });
  }
  return games;
}

const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

export function teamProfile(nombre, games) {
  if (!games.length) return null;
  const won = games.filter((g) => g.pf > g.pa);
  const casa = games.filter((g) => !g.fuera), fuera = games.filter((g) => g.fuera);
  const tot = games.map((g) => g.pf + g.pa);
  const jugadores = new Map();
  const key = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const add = (k, lid) => { if (!lid) return; for (const n of lid.nombres) { const j = jugadores.get(key(n)) || { nombre: n, partidos: new Set(), puntos: [], rebotes: [], asistencias: [] }; if (/[^\x00-\x7f]/.test(n)) j.nombre = n; j[k].push(lid.valor); jugadores.set(key(n), j); } };
  games.forEach((g, i) => { for (const k of ['puntos', 'rebotes', 'asistencias']) { add(k, g[k]); if (g[k]) for (const n of g[k].nombres) jugadores.get(key(n)).partidos.add(i); } });
  // Une "Jokić" o "N. Jokić" con "Nikola Jokić" (mismo apellido, nombre completo único en el equipo).
  const SUF = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
  const last = (n) => { const w = n.split(/\s+/).filter((x) => !SUF.test(x)); return (w.at(-1) || '').toLowerCase(); };
  const isShort = (n) => n.split(/\s+/).length === 1 || /^[A-Z]\.\s/.test(n);
  for (const j of [...jugadores.values()]) {
    if (!isShort(j.nombre)) continue;
    const full = [...jugadores.values()].filter((x) => x !== j && !isShort(x.nombre) && last(x.nombre) === last(j.nombre));
    if (full.length !== 1) continue;
    const f = full[0];
    for (const k of ['puntos', 'rebotes', 'asistencias']) f[k].push(...j[k]);
    jugadores.delete(key(j.nombre));
  }
  return {
    nombre, pj: games.length, g: won.length, p: games.length - won.length,
    puntosAFavor: avg(games.map((g) => g.pf)), puntosEnContra: avg(games.map((g) => g.pa)), puntosTotales: avg(tot),
    casa: { pj: casa.length, g: casa.filter((g) => g.pf > g.pa).length, pf: avg(casa.map((g) => g.pf)), pa: avg(casa.map((g) => g.pa)) },
    fuera: { pj: fuera.length, g: fuera.filter((g) => g.pf > g.pa).length, pf: avg(fuera.map((g) => g.pf)), pa: avg(fuera.map((g) => g.pa)) },
    pctMas220: pct(tot.filter((t) => t > 220.5).length, tot.length), pctMas230: pct(tot.filter((t) => t > 230.5).length, tot.length),
    pctProrroga: pct(games.filter((g) => g.prorroga).length, games.length),
    margenMedio: avg(games.map((g) => g.pf - g.pa)),
    ultimos10: games.slice(-10).map((g) => (g.pf > g.pa ? 'G' : 'P')).join(''),
    ultimosPartidos: games.slice(-5).map((g) => `${g.fecha} ${g.fuera ? '@' : 'vs'} ${g.rival} ${g.pf}-${g.pa}`),
    lideres: [...jugadores.values()].map((j) => ({
      nombre: j.nombre,
      maxAnotador: j.puntos.length, puntosCuandoLidera: avg(j.puntos), maxPuntos: j.puntos.length ? Math.max(...j.puntos) : null,
      maxReboteador: j.rebotes.length, rebotesCuandoLidera: avg(j.rebotes),
      maxAsistente: j.asistencias.length, asistenciasCuandoLidera: avg(j.asistencias),
    })).sort((a, b) => (b.maxAnotador * 3 + b.maxReboteador + b.maxAsistente) - (a.maxAnotador * 3 + a.maxReboteador + a.maxAsistente)).slice(0, 8),
  };
}

export async function buildNba({ log = () => {}, temporada = '2026–27' } = {}) {
  const titles = EQUIPOS_NBA.map((t) => `${temporada} ${t} season`);
  const pages = await wikitextMany(titles);
  const equipos = [];
  for (const [i, t] of titles.entries()) {
    const p = pages.get(t);
    if (!p) { log(`sin página: ${t}`); continue; }
    const prof = teamProfile(EQUIPOS_NBA[i], parseGameLog(p.text));
    if (prof) equipos.push(prof); else log(`sin partidos: ${t}`);
  }
  const all = equipos.flatMap((e) => [e.puntosTotales]);
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', temporada, puntosPorPartido: avg(all), equipos };
}

if (process.argv[1] && process.argv[1].endsWith('nba.mjs')) {
  buildNba({ log: (m) => console.log(m) }).then((d) => { fs.writeFileSync(process.argv[2] || 'nba.json', JSON.stringify(d)); console.log(`${d.equipos.length} equipos, ${d.puntosPorPartido} pts/partido`); });
}
