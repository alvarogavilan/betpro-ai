// Biblioteca completa: une las cinco partes (base, Reino Unido, resto de Europa, Benelux/zona alemana,
// América) y añade los datos de 1ª parte (minutos de gol). La usa el radar para reconstruirla cada noche.
// Uso: node src/biblioteca-completa.mjs [salida.json]
import fs from 'node:fs';
import { LIGAS, buildLibrary, wikitextMany, tableTemplates, parseResults } from './biblioteca.mjs';
import { LIGAS_REINO_UNIDO } from './ligas/reino-unido.mjs';
import { buildLeagueExtra } from './parsers/en-extra.mjs';
import { LIGAS_EUROPA_RESTO } from './ligas/europa-resto.mjs';
import { buildLeagueResto } from './parsers/en-resto.mjs';
import { buildCentroEuropa } from './ligas/centro-europa.mjs';
import { buildAmerica } from './ligas/america.mjs';
import { buildMinutesLibrary } from './minutos.mjs';

const STOP = new Set(['fc', 'afc', 'cf', 'sc', 'fk', 'sk', 'club', 'cd', 'ud', 'ac', 'as', 'sv', 'vv', 'the', 'de', 'and', 'ii', 'u23', 'u21', 'reserves', 'town', 'city', 'united', 'athletic']);
const words = (s = '') => new Set(s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')
  .split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)));

async function buildEn(list, builder, log) {
  const pages = await wikitextMany(list.map((x) => x[1]));
  const need = new Map();
  for (const [, t] of list) {
    const p = pages.get(t);
    if (p && !parseResults(p.text).length) for (const tpl of tableTemplates(p.text)) need.set(tpl.startsWith('Template:') ? tpl : `Template:${tpl}`, t);
  }
  const tpls = need.size ? await wikitextMany([...need.keys()]) : new Map();
  for (const [tpl, t] of need) { const x = tpls.get(tpl); if (x) pages.get(t).text += '\n' + x.text; }
  const out = [];
  for (const [liga, t] of list) {
    const p = pages.get(t);
    if (!p) { log(`sin página: ${t}`); continue; }
    try { const l = builder(liga, p.title, p.text); if (l?.equipos?.length) out.push(l); } catch (e) { log(`${liga}: ${e.message}`); }
  }
  return out;
}

/** Añade a cada equipo su perfil de 1ª parte (solo ligas con 40+ partidos con minutos y equipos con 8+). */
export function attachMinutes(ligas, minutos) {
  const by = new Map(ligas.map((l) => [l.liga, l]));
  let n = 0;
  for (const ml of minutos?.ligas || []) {
    if (/fase final|liguilla/i.test(ml.liga) || (ml.partidosConMinutos || 0) < 40) continue;
    let L = by.get(ml.liga);
    if (!L) {
      L = { liga: ml.liga, temporada: ml.temporada, fuente: ml.fuente, partidos: ml.partidosConMinutos, golesPorPartido: null, pctMas25: null, pct00: null, conResultados: false, equipos: [] };
      ligas.push(L); by.set(L.liga, L);
    }
    L.pctGol1T = ml.pctGol1T; L.partidosConMinutos = ml.partidosConMinutos;
    for (const mt of ml.equipos || []) {
      if ((mt.pj || 0) < 8) continue;
      const W = words(mt.nombre);
      let best = null;
      for (const t of L.equipos) {
        const B = words(t.nombre); let h = 0; for (const w of W) if (B.has(w)) h++;
        if (h && (!best || h > best.h)) best = { h, t };
      }
      const pp = { pj: mt.pj, pctGol1T: mt.pctGol1T, gf1T: mt.gf1T, gc1T: mt.gc1T, gf2T: mt.gf2T, gc2T: mt.gc2T, tramos: mt.tramos };
      if (best) best.t.primeraParte = pp; else L.equipos.push({ nombre: mt.nombre, pj: 0, gf: 0, gc: 0, primeraParte: pp });
      n++;
    }
  }
  return n;
}

/** Une varias listas de ligas; si una liga se repite, gana la última (la más específica). */
export function mergeLeagues(...groups) {
  const order = [], by = new Map();
  for (const g of groups) for (const l of g || []) { if (!by.has(l.liga)) order.push(l.liga); by.set(l.liga, l); }
  return order.map((k) => by.get(k));
}

export async function buildFullLibrary({ log = () => {} } = {}) {
  const step = async (name, fn) => { try { const r = await fn(); log(`${name}: ${r?.length ?? 0} ligas`); return r || []; } catch (e) { log(`${name}: error ${e.message}`); return []; } };
  const base = await step('base', async () => (await buildLibrary(LIGAS, { log })).ligas);
  const uk = await step('Reino Unido', () => buildEn(LIGAS_REINO_UNIDO, (l, t, x) => buildLeagueExtra(l, t, x, 'en'), log));
  const resto = await step('resto de Europa', () => buildEn(LIGAS_EUROPA_RESTO, (l, t, x) => buildLeagueResto(l, t, x, { lang: 'en' }), log));
  const centro = await step('Benelux y zona alemana', async () => (await buildCentroEuropa(undefined, { log })).ligas);
  const america = await step('América', async () => (await buildAmerica(undefined, { log })).ligas);
  const ligas = mergeLeagues(base, uk, resto, centro, america);
  let minutos = null;
  try { minutos = await buildMinutesLibrary(undefined, undefined, { log }); } catch (e) { log(`minutos: error ${e.message}`); }
  const n = attachMinutes(ligas, minutos);
  log(`Total: ${ligas.length} ligas, ${n} equipos con datos de 1ª parte`);
  return { generado: new Date().toISOString(), fuente: 'Wikipedia (CC BY-SA 4.0)', ligas };
}

if (process.argv[1] && process.argv[1].endsWith('biblioteca-completa.mjs')) {
  const file = process.argv[2] || new URL('../data/biblioteca.json', import.meta.url).pathname;
  buildFullLibrary({ log: (m) => console.log(m) }).then((lib) => { fs.writeFileSync(file, JSON.stringify(lib)); console.log(`Guardada en ${file}`); });
}
