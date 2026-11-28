// Ligas menores de Países Bajos, Bélgica, Alemania, Austria y Suiza (temporada 2026/27).
// [liga como la llama Bet365, título exacto en Wikipedia, idioma de la Wikipedia, (opcional) encabezado de sección
//  a recortar cuando la página reúne varias categorías]. Títulos verificados el 2026-11-28.
// Uso: node src/ligas/centro-europa.mjs [salida.json]
import fs from 'node:fs';
import { wikitextManyLang } from '../wiki-multi.mjs';
import { buildLeagueNlDe, sliceSection } from '../parsers/nl-de.mjs';

export const LIGAS_CENTRO_EUROPA = [
  // Países Bajos (la antigua Hoofdklasse es hoy la Vierde Divisie)
  ['Países Bajos - Eerste Divisie', '2026–27 Eerste Divisie', 'en'],
  ['Países Bajos - Tweede Divisie', 'Tweede divisie 2026/27', 'nl'],
  ['Países Bajos - Derde Divisie', 'Derde divisie 2026/27', 'nl'],
  ['Países Bajos - Vierde Divisie', 'Vierde divisie 2026/27', 'nl'],
  // Bélgica
  ['Bélgica - Primera División B', '2026–27 Challenger Pro League', 'en'],
  ['Bélgica - División 1 Nacional', '2026–27 Belgian Division 1', 'en'],
  ['Bélgica - División 2 Nacional', '2026–27 Belgian Division 2', 'en'],
  ['Bélgica - División 3 Nacional', '2026–27 Belgian Division 3', 'en'],
  // Alemania
  ['Alemania - 3. Liga', '3. Fußball-Liga 2026/27', 'de'],
  ['Alemania - Regionalliga Nord', 'Fußball-Regionalliga Nord 2026/27', 'de'],
  ['Alemania - Regionalliga Nordost', 'Fußball-Regionalliga Nordost 2026/27', 'de'],
  ['Alemania - Regionalliga West', 'Fußball-Regionalliga West 2026/27', 'de'],
  ['Alemania - Regionalliga Südwest', 'Fußball-Regionalliga Südwest 2026/27', 'de'],
  ['Alemania - Regionalliga Bayern', 'Fußball-Regionalliga Bayern 2026/27', 'de'],
  ['Alemania - Oberliga Schleswig-Holstein', 'Fußball-Oberliga Schleswig-Holstein 2026/27', 'de'],
  ['Alemania - Oberliga Hamburg', 'Fußball-Oberliga Hamburg 2026/27', 'de'],
  ['Alemania - Bremen-Liga', 'Fußball-Bremen-Liga 2026/27', 'de'],
  ['Alemania - Oberliga Niedersachsen', 'Fußball-Oberliga Niedersachsen 2026/27', 'de'],
  ['Alemania - Oberliga Nordost', 'Fußball-Oberliga Nordost 2026/27', 'de'],
  ['Alemania - Oberliga Westfalen', 'Fußball-Oberliga Westfalen 2026/27', 'de'],
  ['Alemania - Oberliga Niederrhein', 'Fußball-Oberliga Niederrhein 2026/27', 'de'],
  ['Alemania - Oberliga Mittelrhein', 'Fußball-Mittelrheinliga 2026/27', 'de'],
  ['Alemania - Oberliga Hessen', 'Fußball-Hessenliga 2026/27', 'de'],
  ['Alemania - Oberliga Rheinland-Pfalz/Saar', 'Fußball-Oberliga Rheinland-Pfalz/Saar 2026/27', 'de'],
  ['Alemania - Oberliga Baden-Württemberg', 'Fußball-Oberliga Baden-Württemberg 2026/27', 'de'],
  ['Alemania - Bayernliga', 'Fußball-Bayernliga 2026/27', 'de'],
  // Austria (desde 2026/27 la Regionalliga tiene cuatro grupos: Ost, Süd, Nord y West)
  ['Austria - 2ª Liga', '2026–27 Austrian Football Second League', 'en'],
  ['Austria - Regionalliga', 'Österreichische Fußballmeisterschaft 2026/27', 'de', 'Dritte Leistungsstufe'],
  // Suiza
  ['Suiza - Challenge League', '2026–27 Swiss Challenge League', 'en'],
  ['Suiza - Promotion League', 'Promotion League 2026/27', 'de'],
  ['Suiza - 1. Liga', '2026–27 1. Liga Classic', 'en'],
];

/** Construye la biblioteca de estas ligas (misma forma que buildLibrary de biblioteca.mjs). */
export async function buildCentroEuropa(ligas = LIGAS_CENTRO_EUROPA, { fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const pages = new Map();
  for (const lang of [...new Set(ligas.map((l) => l[2]))]) {
    const got = await wikitextManyLang(lang, [...new Set(ligas.filter((l) => l[2] === lang).map((l) => l[1]))], fetchImpl);
    for (const [t, p] of got) pages.set(`${lang}:${t}`, p);
  }
  const out = [];
  for (const [liga, title, lang, section] of ligas) {
    const p = pages.get(`${lang}:${title}`);
    if (!p) { log(`sin página: ${lang}:${title}`); continue; }
    const l = buildLeagueNlDe(liga, p.title, sliceSection(p.text, section), lang);
    if (l.equipos.length) { out.push(l); log(`${liga}: ${l.equipos.length} equipos, ${l.partidos} partidos, ${l.golesPorPartido} goles/partido${l.conResultados ? '' : ' (solo clasificación)'}`); }
    else log(`sin tabla: ${lang}:${p.title}`);
  }
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas: out };
}

if (process.argv[1] && process.argv[1].endsWith('centro-europa.mjs')) {
  const file = process.argv[2] || new URL('../../data/biblioteca-centro-europa.json', import.meta.url).pathname;
  buildCentroEuropa(LIGAS_CENTRO_EUROPA, { log: (m) => console.log(m) }).then((lib) => {
    fs.mkdirSync(file.replace(/\/[^/]*$/, '') || '.', { recursive: true });
    fs.writeFileSync(file, JSON.stringify(lib));
    console.log(`Biblioteca guardada: ${lib.ligas.length} ligas -> ${file}`);
  });
}
