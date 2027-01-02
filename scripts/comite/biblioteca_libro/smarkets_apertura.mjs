// Biblioteca · fotos de APERTURA y de HORAS ANTES de Smarkets (API pública, sin clave). El registro de siempre
// (registro_mercados/smarkets_registro.mjs, rama mercados-registro) solo fotografía lo que empieza en ≤ 80 min (cierre)
// y liquida todo; esto añade las fotos de 26 h → 80 min antes, con los MISMOS ids de evento, mercado y contrato, de modo
// que apertura (primera foto), horas antes y cierre se cruzan con los resultados de mercados-registro.
//   Deportes: los de partido (fútbol, baloncesto, tenis, hockey, NFL, béisbol, críquet, dardos, snooker, voleibol,
//   balonmano, rugby, boxeo, MMA, esports…). Caballos solo de Reino Unido e Irlanda. Los galgos, el resto de carreras y el tenis de mesa (miles de eventos) se quedan solo con la
//   foto de cierre del registro de siempre.
//   Se guarda una fila por evento con el mismo formato que mercados-registro (merc → c: back/lay/vb), pero SOLO los
//   contratos cuyo precio cambió desde la foto anterior de este relevo (la primera foto de cada relevo va completa).
// Uso: node smarkets_apertura.mjs <dir> fotos|prueba [desde_min=80] [hasta_min=1560]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { todo, mercadosDe, contratosDe, cotizaciones, filasFoto, estado } from '../registro_mercados/smarkets_registro.mjs';

const [, , DIR = 'reg', MODO = 'fotos', DESDE = '80', HASTA = '1560'] = process.argv;
const TIPOS = (process.env.TIPOS || 'football_match,basketball_match,tennis_match,ice_hockey_match,american_football_match,baseball_match,' +
  'cricket_match,darts_match,snooker_match,volleyball_match,handball_match,rugby_union_match,rugby_league_match,boxing_match,mma_match,' +
  'horse_racing_race,csgo_match,dota_2_match,league_of_legends_match,valorant_match,aussie_rules_match,futsal_match,floorball_match,badminton_match').split(',');
const EST = path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'smk_apertura_estado.json');
const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';

// caballos: solo Reino Unido e Irlanda (los hipódromos de fuera llevan el país al final), para medir la «mejor cuota garantizada»
const ukIrlanda = (e) => !/^\/sport\/horse-racing\/[^/]*-(usa|jpn|fra|nz|aus|rsa|hkg|uae|kor|bhr|sgp|qat|ksa|arg|chi|uru|per|ger|ita|swe|nor|den|ind|can|bra|tur)\//.test(e.full_slug || '');
async function main() {
  const ahora = Date.now(), t0 = ahora + (+DESDE) * 60000, t1 = ahora + (+HASTA) * 60000;
  const evs = [], porTipo = {};
  for (const tipo of TIPOS) {
    const r = await todo(`/events/?state=upcoming&type=${tipo}&start_datetime_min=${iso(t0)}&start_datetime_max=${iso(t1)}&sort=start_datetime,id&limit=50`, 'events', 40) || [];
    const ok = r.filter((e) => e.type === tipo && Date.parse(e.start_datetime) >= t0 && Date.parse(e.start_datetime) <= t1 && (tipo !== 'horse_racing_race' || ukIrlanda(e)));
    porTipo[tipo] = ok.length; evs.push(...ok);
  }
  console.log(`ventana ${DESDE}-${HASTA} min · eventos ${evs.length}`, JSON.stringify(Object.fromEntries(Object.entries(porTipo).filter(([, n]) => n))));
  if (!evs.length) return;
  const ms = await mercadosDe(evs.map((e) => e.id));
  const mids = ms.map((m) => m.id);
  const cs = await contratosDe(mids, true);
  const hl = {}, qs = await cotizaciones(mids, hl);
  const filas = filasFoto(evs, ms, cs, qs, {}, ahora, hl).filter((f) => f.merc.length);
  // solo lo que cambia (la primera foto del relevo va completa)
  let previo = {}; if (MODO !== 'prueba') try { previo = JSON.parse(fs.readFileSync(EST, 'utf8')); } catch {}
  let nC = 0, nT = 0; const nuevo = {};   // el estado solo guarda los contratos de la ventana actual
  for (const f of filas) {
    for (const m of f.merc) {
      m.c = m.c.filter((c) => { nT++; const k = `${c.back}|${c.lay}`; nuevo[c.id] = k; if (previo[c.id] === k) return false; nC++; return true; });
      for (const c of m.c) delete c.s;
      delete m.s;
    }
    f.merc = f.merc.filter((m) => m.c.length);
  }
  const salida = filas.filter((f) => f.merc.length);
  const fd = {}; for (const f of salida) fd[f.dep] = (fd[f.dep] || 0) + 1;
  const cab = { tipo: 'barrido', t: new Date(ahora).toISOString(), desde_min: +DESDE, hasta_min: +HASTA, eventos: evs.length, mercados: ms.length,
    contratos: nT, cambios: nC, por_deporte: fd, peticiones: estado.peticiones, http: estado.http, minutos: Math.round((Date.now() - ahora) / 6000) / 10 };
  console.log(JSON.stringify(cab));
  if (MODO === 'prueba') { console.log(JSON.stringify(salida[0] || {}).slice(0, 800)); return; }
  const d = new Date(ahora).toISOString();
  const f = path.join(DIR, 'fotos', d.slice(0, 10), d.slice(11, 19).replace(/:/g, '') + '.jsonl.gz');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, zlib.gzipSync([cab, ...salida].map((x) => JSON.stringify(x)).join('\n') + '\n'));
  fs.writeFileSync(EST, JSON.stringify(nuevo));
}
await main();
