// Biblioteca de baloncesto desde Wikipedia (CC BY-SA): ligas con resultados partido a partido
// (puntos a favor y en contra por equipo, puntos totales por partido).
// Uso: node src/baloncesto.mjs [salida.json]
import fs from 'node:fs';
import { wikitextMany, tableTemplates } from './biblioteca.mjs';
import { buildLeagueExtra } from './parsers/en-extra.mjs';

export const LIGAS_BALONCESTO = [
  ['Italia - Lega Basket Serie A', '2026–27 LBA season'],
  ['Alemania - Basketball Bundesliga', '2026–27 Basketball Bundesliga'],
  ['Turquía - Basketbol Süper Ligi', '2026–27 Basketbol Süper Ligi'],
  ['Europa - EuroCup', '2026–27 EuroCup Basketball'],
  ['Europa - Basketball Champions League', '2026–27 Basketball Champions League'],
  ['Adriático - Liga ABA', '2026–27 ABA League First Division'],
  ['Europa - EuroLeague', '2026–27 EuroLeague'],
  ['España - Liga ACB', '2026–27 ACB season'],
  ['Francia - LNB Élite', '2026–27 LNB Élite season'],
  ['Grecia - Greek Basket League', '2026–27 Greek Basketball League'],
];

/** Convierte el formato de liga (goles) a baloncesto (puntos). */
export function toBasket(l) {
  const equipos = l.equipos.filter((t) => t.pj > 0).map((t) => ({
    nombre: t.nombre, grupo: t.grupo ?? null, pos: t.pos ?? null, pj: t.pj, g: t.g, p: t.p,
    puntosAFavor: t.pj ? Math.round((t.gf / t.pj) * 10) / 10 : null, puntosEnContra: t.pj ? Math.round((t.gc / t.pj) * 10) / 10 : null,
    puntosPorPartido: t.pj ? Math.round(((t.gf + t.gc) / t.pj) * 10) / 10 : null,
    casa: t.casa ?? null, fuera: t.fuera ?? null,
  }));
  return { liga: l.liga, temporada: l.temporada, fuente: l.fuente, partidos: l.partidos, puntosPorPartido: l.golesPorPartido, equipos };
}

export async function buildBasketball({ log = () => {} } = {}) {
  const pages = await wikitextMany(LIGAS_BALONCESTO.map((x) => x[1]));
  const need = new Map();
  for (const [, t] of LIGAS_BALONCESTO) { const p = pages.get(t); if (p) for (const tpl of tableTemplates(p.text)) need.set(`Template:${tpl.replace(/^Template:/, '')}`, t); }
  const tp = need.size ? await wikitextMany([...need.keys()]) : new Map();
  for (const [k, t] of need) { const x = tp.get(k); if (x) pages.get(t).text += '\n' + x.text; }
  const ligas = [];
  for (const [liga, t] of LIGAS_BALONCESTO) {
    const p = pages.get(t);
    if (!p) { log(`sin página: ${t}`); continue; }
    const l = toBasket(buildLeagueExtra(liga, p.title, p.text, 'en'));
    if (l.equipos.length && l.puntosPorPartido > 100) { ligas.push(l); log(`${liga}: ${l.equipos.length} equipos, ${l.partidos} partidos, ${l.puntosPorPartido} pts/partido`); }
    else log(`sin resultados con puntos: ${t}`);
  }
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas };
}

if (process.argv[1] && process.argv[1].endsWith('baloncesto.mjs')) {
  buildBasketball({ log: (m) => console.log(m) }).then((b) => { fs.writeFileSync(process.argv[2] || 'baloncesto.json', JSON.stringify(b)); console.log('ok', b.ligas.length); });
}
