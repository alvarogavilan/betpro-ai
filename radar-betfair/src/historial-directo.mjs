#!/usr/bin/env node
// Historial del directo 1ª parte para las ligas que no están en Football Charts (Sudamérica, MLS, México, copas
// europeas…): descarga de ESPN (gratis, sin clave) todos los partidos terminados desde 2023 con el minuto de cada gol,
// y amplía src/datos/directo_1t_ligas.json con la ficha por minuto y el desplazamiento de cada liga, con el mismo
// método que las 34 ligas ya validadas (scripts/comite/ficha/directo_ligas.py: tasa por minuto y desplazamiento logit
// sobre la tasa global encogido con k = 200). Solo entra una liga con 200 partidos válidos y 50 casos o más.
// Uso: node src/historial-directo.mjs <salida.jsonl> [desde AAAA-MM-DD] [ligas separadas por comas]
//      node src/historial-directo.mjs --ampliar <entrada.jsonl> <directo_1t_ligas.json>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registro } from './recolector.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const NUEVAS = ['arg.1', 'arg.2', 'col.1', 'chi.1', 'per.1', 'uru.1', 'ecu.1', 'par.1', 'bol.1', 'ven.1', 'usa.1', 'usa.usl.1', 'mex.1', 'mex.2',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'conmebol.libertadores', 'conmebol.sudamericana'];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(fetchFn, url) {
  for (let i = 0; ; i++) {
    let r;
    try { r = await fetchFn(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'betpro-biblioteca/1.0' } }); }
    catch (e) { if (i >= 3) throw e; await espera(1500 * 2 ** i); continue; }
    if (r.ok) return await r.json();
    const err = Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    if (r.status < 500 && r.status !== 429) throw err;   // 4xx: la consulta no vale, no se reintenta igual
    if (i >= 3) throw err; await espera(1500 * 2 ** i);
  }
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Registro de ESPN → fila compacta: minutos de los goles de la 1ª parte y total al descanso. */
export function fila(r) {
  if (!r?.terminado || !r.descanso || !Array.isArray(r.goles)) return null;
  // ESPN a veces no trae el detalle de los goles (o lo trae incompleto): solo vale si cuadra con el marcador final
  if (r.gl == null || r.gv == null || r.goles.length !== r.gl + r.gv) return null;
  const ht = r.descanso[0] + r.descanso[1];
  const g1 = r.goles.filter((g) => g.min != null && (g.min <= 45 || /^45'?\+/.test(g.txt || ''))).map((g) => ({ m: Math.min(g.min, 45), e: g.equipo })).sort((a, b) => a.m - b.m);
  if (g1.length !== ht) return null;
  const m1 = g1.map((g) => g.m);
  // quién marcó cada gol de la 1ª parte (l/v, en orden) y rojas de la 1ª parte [minuto, l/v]: para estudiar 1-1 frente a 2-0 y las expulsiones
  const e1 = g1.map((g) => g.e).join('');
  const r1 = (r.rojas || []).map((x) => [parseInt(String(x.txt || ''), 10), x.equipo]).filter(([m]) => Number.isFinite(m) && m <= 45);
  return { liga: r.liga, fecha: String(r.fecha).slice(0, 10), m1, ht, ...(e1 && /^[lv]+$/.test(e1) ? { e1 } : {}), ...(r1.length ? { r1 } : {}) };
}

export async function descargar({ desde = '2023-01-01', ligas = NUEVAS, fetchFn = globalThis.fetch, log = console.log } = {}) {
  const out = [], hoy = new Date();
  for (const lg of ligas) {
    let n = 0, nombre = null; const vistos = new Set(), desdeAqui = out.length;
    let modo = 0;   // 0: mes entero; 1: semanas; 2: día a día (ESPN rechaza con 400 algunos rangos largos)
    const tramos = (d, fin) => {
      if (modo === 0) return [[d, fin, '&limit=1000']];
      const paso = modo === 1 ? 7 : 1, t = [];
      for (let a = d; a <= fin; a = new Date(a.getTime() + paso * 864e5)) { const b = new Date(Math.min(fin.getTime(), a.getTime() + (paso - 1) * 864e5)); t.push([a, b, modo === 1 ? '&limit=200' : '']); }
      return t;
    };
    for (let d = new Date(`${desde}T00:00:00Z`); d < hoy; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
      const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      for (const [a, b, extra] of tramos(d, fin)) {
        const q = modo === 2 ? ymd(a) : `${ymd(a)}-${ymd(b)}`;
        try {
          const js = await json(fetchFn, `${ESPN}/${lg}/scoreboard?dates=${q}${extra}`), evs = js.events || [];
          if (!nombre && js.leagues?.[0]?.name) nombre = js.leagues[0].name;
          for (const ev of evs) { if (vistos.has(ev.id)) continue; const f = fila(registro(ev, 'futbol', lg)); if (f) { vistos.add(ev.id); out.push(f); n++; } }
        } catch (e) {
          if (e.status === 400 && modo < 2) { modo++; log(`${lg} ${q}: HTTP 400, paso a ${modo === 1 ? 'semanas' : 'días'}`); d = new Date(d.getTime() - 1); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); break; }
          log(`${lg} ${q}: ${e.message}`);
        }
      }
    }
    if (nombre && out.length > desdeAqui) out[desdeAqui].nombre = nombre;
    log(`${lg}${nombre ? ` (${nombre})` : ''}: ${n} partidos con minutos completos`);
  }
  return out;
}

/** Todas las ligas de fútbol del catálogo de ESPN (sin amistosos ni categorías inferiores de edad). */
export const FUERA_CATALOGO = /friendly|amistos|\bu-?1\d\b|\bu-?2[0-3]\b|\.u\d\d|youth|olympic|club\.friendly|\.trial|esports|beach/i;
export async function listar(fetchFn = globalThis.fetch) {
  const js = await json(fetchFn, 'https://sports.core.api.espn.com/v2/sports/soccer/leagues?limit=1000');
  const slugs = (js.items || []).map((x) => (String(x.$ref || '').match(/\/leagues\/([^/?]+)/) || [])[1]).filter(Boolean);
  return [...new Set(slugs)].filter((s) => !FUERA_CATALOGO.test(s)).sort();
}
/** Códigos de país (estilo FIFA, como los usa ESPN) para sondear ligas que el catálogo no lista: <país>.1, .2 y .w.1. */
export const PAISES = ('afg alb alg and ang aia atg arg arm aru aus aut aze bah bhr ban brb blr bel blz ben ber bhu bol bih bot bra vgb bru bul bfa bdi '
  + 'cam cmr can cpv cay cta cha chi chn tpe col com cog cok crc cro cub cuw cyp cze den dji dma dom cod ecu egy slv eng eqg eri est swz eth '
  + 'fro fij fin fra gab gam geo ger gha gib gre grn gua gui gnb guy hai hon hkg hun isl ind idn irn irq isr ita civ jam jpn jor kaz ken kor '
  + 'prk kos kuw kgz lao lva lbn les lbr lby lie ltu lux mac mad mwi mas mdv mli mlt mtn mri mex mda mng mne msr mar moz mya nam nep ned ncl '
  + 'nzl nca nig nga mkd nir nor oma pak ple pan png par per phi pol por pur qat irl rou rus rwa skn lca vin sam smr stp ksa sco sen srb sey '
  + 'sle sgp svk svn sol som rsa ssd esp sri sdn sur swe sui syr tah tjk tan tha tls tog tga tri tun tur tkm tca uga ukr uae usa uru vir uzb '
  + 'van ven vie wal yem zam zim').split(/\s+/).filter(Boolean);
/** Sondea <país>.1, .2 y .w.1 en el marcador de ESPN: existe si responde con esa misma liga. */
export async function sondear(fetchFn = globalThis.fetch, paises = PAISES, log = () => {}, pausa = 400) {
  const cand = paises.flatMap((c) => [`${c}.1`, `${c}.2`, `${c}.w.1`]), ok = [], dudosas = [];
  // de 3 en 3 y con pausa: a ritmo alto ESPN deja de responder y el sondeo se queda a medias
  const probar = async (c) => {
    for (let i = 0; i < 4; i++) {
      try { const r = await fetchFn(`${ESPN}/${c}/scoreboard`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
        if (r.status === 400 || r.status === 404) return false;
        if (r.ok) { const js = await r.json(); return (js.leagues || []).some((l) => l.slug === c); }
      } catch {}
      if (pausa) await espera(3000 * (i + 1));
    }
    dudosas.push(c); return false;
  };
  for (let i = 0; i < cand.length; i += 3) {
    const r = await Promise.all(cand.slice(i, i + 3).map(probar));
    cand.slice(i, i + 3).forEach((c, j) => r[j] && ok.push(c));
    if (pausa) await espera(pausa);
  }
  log(`sondeo: ${ok.length} ligas responden (${ok.join(', ')})${dudosas.length ? ` · sin respuesta: ${dudosas.join(', ')}` : ''}`);
  return ok.sort();
}
/** Reparte las ligas en g grupos (para descargarlas en paralelo). */
export const grupos = (ligas, g) => Array.from({ length: Math.min(g, ligas.length) }, (_, i) => ligas.filter((_, j) => j % g === i).join(','));

const lgt = (p) => Math.log(p / (1 - p));
/** Ficha y desplazamiento de cada liga nueva, con la tasa global por estado («base_estado») de las 34 ligas validadas. */
/** Ligas menores (6/12/2026, scripts/comite/catalogo/ligas_sin_historia.py): con menos de 200 partidos o 50 casos de
 *  «2 goles», la tasa de goles de la 1ª parte de la liga (se aprende con TODOS sus partidos) predice el 3.er gol:
 *  desplazamiento = BETA · ln(goles 1ªP de la liga, encogidos con 20 partidos / media). Examen a ciegas (aprender hasta
 *  junio 2025, examinar después): mejora la predicción en todos los grupos; en las ligas que estaban fuera, con un colchón
 *  del 10 % (el doble que las de ESPN) quedan en positivo a la cuota mínima. Se exige ≥ 30 partidos y minutos de gol
 *  fiables (media de goles al descanso ≥ 0,78: ESPN no los da en Zambia, Kenia, Nigeria…, que salen con 0-0,5). */
export const MENOR = { minPartidos: 30, beta: 1.1, k1t: 20, colchon: 1.10, minGoles1t: 0.78 };
export function ampliar(tabla, filas, { minPartidos = 200, minEstados = 50, k = 200 } = {}) {
  const g = tabla.base_estado; if (!g) throw new Error('falta base_estado en la tabla');
  const porLiga = {};
  for (const f of filas) (porLiga[f.liga] ||= []).push(f);
  const g1 = (fs_) => fs_.reduce((s, f) => s + f.ht, 0) / fs_.length;
  const fiables = Object.values(porLiga).filter((fs_) => g1(fs_) >= MENOR.minGoles1t).flat();
  const media1t = fiables.length ? g1(fiables) : 1.2;
  tabla.prior_1t = { media: +media1t.toFixed(3), beta: MENOR.beta, k: MENOR.k1t }; tabla.colchon_menor = MENOR.colchon;
  const nuevas = {};
  const menor = (lg, fs_) => {   // liga menor: desplazamiento por goles de la 1ª parte + lo propio (encogido), colchón 10 %
    let n = 0, y = 0, b = 0;
    for (const f of fs_) for (let m = 17; m <= 26; m++) if (f.m1.filter((t) => t <= m).length === 2) { n++; y += f.ht >= 3 ? 1 : 0; b += g[m]; break; }
    const tasa = (fs_.reduce((s, f) => s + f.ht, 0) + MENOR.k1t * media1t) / (fs_.length + MENOR.k1t);
    const off = MENOR.beta * Math.log(tasa / media1t) + (n ? (n / (n + k)) * (lgt(Math.min(0.98, Math.max(0.02, y / n))) - lgt(b / n)) : 0);
    const ficha = { partidos: fs_.length, goles_1t: +(fs_.reduce((s, f) => s + f.ht, 0) / fs_.length).toFixed(2), por_minuto: {}, fuente_espn: true, menor: true };
    const nom = fs_.find((f) => f.nombre)?.nombre; if (nom) ficha.nombre = nom;
    if (lg.startsWith('ls.')) { delete ficha.fuente_espn; ficha.fuente = 'livescore'; }
    tabla.ligas[lg] = ficha; tabla.desplazamiento[lg] = Math.max(-0.5, Math.min(0.5, Math.round(off * 1000) / 1000));
    nuevas[lg] = { partidos: fs_.length, estados: n, menor: true, desplazamiento: tabla.desplazamiento[lg] };
  };
  for (const [lg, fs_] of Object.entries(porLiga)) {
    if (tabla.ligas[lg] && !tabla.ligas[lg].fuente_espn && !tabla.ligas[lg].fuente) continue;   // las de Football Charts no se tocan
    const quitar = () => { delete tabla.ligas[lg]; delete tabla.desplazamiento[lg]; };
    if (g1(fs_) < MENOR.minGoles1t) { quitar(); nuevas[lg] = { partidos: fs_.length, fuera: 'ESPN no da los minutos de gol' }; continue; }
    if (fs_.length < minPartidos) {
      if (fs_.length < MENOR.minPartidos) { quitar(); nuevas[lg] = { partidos: fs_.length, fuera: `menos de ${MENOR.minPartidos} partidos` }; continue; }
      menor(lg, fs_); continue;
    }
    const ficha = { partidos: fs_.length, goles_1t: +(fs_.reduce((s, f) => s + f.ht, 0) / fs_.length).toFixed(2),
      pct_1t_3mas: +(100 * fs_.filter((f) => f.ht >= 3).length / fs_.length).toFixed(1), por_minuto: {}, fuente_espn: true };
    const nom = fs_.find((f) => f.nombre)?.nombre; if (nom) ficha.nombre = nom;
    if (lg.startsWith('ls.')) { delete ficha.fuente_espn; ficha.fuente = 'livescore'; }
    for (let m = 17; m <= 26; m++) {
      const c = fs_.filter((f) => f.m1.filter((t) => t <= m).length === 2);
      if (c.length) ficha.por_minuto[m] = [c.length, +(100 * c.filter((f) => f.ht >= 3).length / c.length).toFixed(1)];
    }
    // estados: primer minuto 17-26 con exactamente 2 goles (igual que directo_ligas.py)
    let n = 0, y = 0, b = 0;
    for (const f of fs_) for (let m = 17; m <= 26; m++) if (f.m1.filter((t) => t <= m).length === 2) { n++; y += f.ht >= 3 ? 1 : 0; b += g[m]; break; }
    if (n < minEstados) { menor(lg, fs_); continue; }
    const off = (n / (n + k)) * (lgt(Math.min(0.98, Math.max(0.02, y / n))) - lgt(b / n));
    tabla.ligas[lg] = ficha; tabla.desplazamiento[lg] = Math.round(off * 1000) / 1000;
    nuevas[lg] = { partidos: fs_.length, estados: n, tasa: +(100 * y / n).toFixed(1), esperado: +(100 * b / n).toFixed(1), desplazamiento: tabla.desplazamiento[lg] };
  }
  // ligas que la biblioteca diaria debe seguir recogiendo (las que juegan de verdad, aunque aún no lleguen al mínimo)
  tabla.recoger = [...new Set([...(tabla.recoger || []), ...Object.entries(porLiga).filter(([, x]) => x.length >= 30).map(([k]) => k)])].sort();
  return nuevas;
}

async function main() {
  if (process.argv[2] === '--listar') {   // salida: JSON con los grupos de ligas para la matriz de GitHub Actions
    const g = Number(process.argv[3] || 30), sobra = new Set(String(process.argv[4] || '').split(',').filter(Boolean));
    let cat = []; try { cat = await listar(); } catch (e) { console.error(`catálogo: ${e.message}`); }
    const son = await sondear(globalThis.fetch, PAISES, (m) => console.error(m));
    const ls = [...new Set([...cat, ...son])].sort().filter((x) => !sobra.has(x));
    console.error(`${ls.length} ligas en el catálogo de ESPN`); console.log(JSON.stringify(grupos(ls, g))); return;
  }
  if (process.argv[2] === '--ampliar') {
    const [, , , ent, tf] = process.argv;
    const filas = fs.readFileSync(ent, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const tabla = JSON.parse(fs.readFileSync(tf, 'utf8'));
    const r = ampliar(tabla, filas); console.log(JSON.stringify(r, null, 1));
    tabla.fuente = 'Football Charts (CC BY 4.0) 2023-2026 + ESPN 2023-2026 (ligas sin Football Charts)';
    fs.writeFileSync(tf, JSON.stringify(tabla)); return;
  }
  const [, , f, desde, ls] = process.argv;
  const filas = await descargar({ desde: desde || '2023-01-01', ligas: ls ? ls.split(',') : NUEVAS });
  fs.writeFileSync(f || 'historial_directo.jsonl', filas.map((x) => JSON.stringify(x)).join('\n') + '\n');
  if (!filas.length) { console.error('ESPN no devolvió partidos'); process.exitCode = 1; }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
