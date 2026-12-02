// BORRADOR · Registro de datos en directo para el método «gol en la 1ª parte» (biblioteca + estadísticas del min 12-15).
// Objetivo: construir NUESTRA PROPIA base (ligas menores, Bet365, minuto a minuto) que hoy no existe gratis, sin pasar
// de la cuota libre de API-Football (100 consultas/día). Este módulo NO llama a la red: sólo funciones puras + E/S de
// fichero. Se integra en src/alertas-directo.mjs pasando las respuestas que ese script ya descarga.
//
// Presupuesto diario (cuota gratis = 100):
//   · /fixtures?live=all cada 15 min de 9 a 23 h  ≈ 56   (ya lo hace alertas-directo; además trae el marcador al descanso
//                                                          -> el resultado de cada registro se resuelve GRATIS)
//   · /odds/live cuando hay partidos vigilados      ≈ 10-15
//   · estadísticas de candidatos                    ≈ 20-25  -> preferible /fixtures?ids=a-b-c (hasta 20 partidos por
//     consulta; según la documentación de API-Football devuelve statistics+events por partido; VERIFICAR con 1 llamada);
//     si no, /fixtures/statistics?fixture=ID (1 consulta por partido).
//   · cierre del día: /fixtures?ids=… para resolver los que no se vieron al descanso ≈ 1-3
//   Total ≈ 90-99. planConsultas() reparte lo que quede.
import fs from 'node:fs';

// ---------- 1. Estadísticas de API-Football -> rasgos ----------
const NUM = (v) => {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace('%', '').trim());
  return Number.isFinite(n) ? n : 0;
};
const CLAVES = {
  'Shots on Goal': 'puerta', 'Shots off Goal': 'fuera', 'Total Shots': 'remates', 'Blocked Shots': 'bloqueados',
  'Shots insidebox': 'dentroArea', 'Shots outsidebox': 'fueraArea', 'Corner Kicks': 'corners', 'Ball Possession': 'posesion',
  'Fouls': 'faltas', 'Offsides': 'fueras', 'Goalkeeper Saves': 'paradas', 'Total passes': 'pases', 'expected_goals': 'xg',
  'Yellow Cards': 'amarillas', 'Red Cards': 'rojas',
};
// Acepta: (a) respuesta de /fixtures/statistics (j.response = [{team, statistics:[{type,value}]}, …]),
//         (b) un elemento de /fixtures?ids=… (item.statistics con la misma forma), o (c) el objeto completo {response:[…]}.
export function rasgosEstadisticas(entrada, idLocal = null) {
  const arr = Array.isArray(entrada) ? entrada : Array.isArray(entrada?.statistics) ? entrada.statistics : Array.isArray(entrada?.response) ? entrada.response : [];
  if (arr.length < 2) return null;
  // orden: local primero (si se conoce su id); si no, el orden que da la API (local, visitante)
  let [h, a] = arr;
  if (idLocal != null && arr[1]?.team?.id === idLocal) [h, a] = [arr[1], arr[0]];
  const uno = (t) => {
    const o = {}; for (const k of Object.values(CLAVES)) o[k] = 0;
    for (const s of t?.statistics || []) if (CLAVES[s.type]) o[CLAVES[s.type]] = NUM(s.value);
    if (!o.remates) o.remates = o.puerta + o.fuera + o.bloqueados;   // algunas ligas sólo dan los parciales
    return o;
  };
  const L = uno(h), V = uno(a);
  const total = {}; for (const k of Object.keys(L)) total[k] = k === 'posesion' ? null : +(L[k] + V[k]).toFixed(2);
  // «ataques peligrosos» no existe en API-Football: aproximación = remates dentro del área + córners
  const peligro = total.dentroArea + total.corners;
  const vacias = Object.values(total).every((x) => !x);   // liga sin cobertura de estadísticas
  return { local: L, visitante: V, total, peligro, maxRematesEquipo: Math.max(L.remates, V.remates), sinCobertura: vacias };
}

// ---------- 2. Resultado de la 1ª parte a partir de un elemento de /fixtures (live=all o ids=) ----------
export function resultadoPrimeraParte(item) {
  const st = item?.fixture?.status?.short, m = item?.fixture?.status?.elapsed;
  const ht = item?.score?.halftime;
  const goles1 = (item?.events || []).filter((e) => e.type === 'Goal' && !/missed/i.test(e.detail || '') && (e.time?.elapsed ?? 99) <= 45)
    .map((e) => (e.time.elapsed) + (e.time.extra ? e.time.extra / 100 : 0));
  if (ht && ht.home != null && ht.away != null && st !== '1H') {
    return { resuelto: true, gol1T: ht.home + ht.away > 0, ht: `${ht.home}-${ht.away}`, minPrimerGol: goles1.length ? Math.min(...goles1) : null };
  }
  // aún en la 1ª parte pero ya hay gol -> resuelto como acierto
  if (st === '1H' && ((item?.goals?.home ?? 0) + (item?.goals?.away ?? 0)) > 0) return { resuelto: true, gol1T: true, ht: null, minPrimerGol: goles1.length ? Math.min(...goles1) : m ?? null };
  if (['PST', 'CANC', 'ABD', 'AWD', 'WO'].includes(st)) return { resuelto: true, anulado: true, gol1T: null };
  return { resuelto: false };
}

// ---------- 3. Crear y guardar registros ----------
// candidato = salida de candidatos() de alertas-directo (prob, ligaP, eq, n0, racha, liga, local, visitante, id, minuto)
export function crearRegistro({ candidato, rasgos, minuto, cuotaBet365 = null, cuotaApi = null, ahora = Date.now() }) {
  if (!candidato?.id) throw new Error('candidato sin id');
  return {
    id: String(candidato.id), fecha: new Date(ahora).toISOString(), liga: candidato.liga, local: candidato.local, visitante: candidato.visitante,
    minuto, marcador: '0-0',
    biblioteca: { prob: round(candidato.prob), liga: round(candidato.ligaP), equipos: round(candidato.eq), n: candidato.n0 ?? null, racha: round(candidato.racha) },
    directo: rasgos ? { remates: rasgos.total.remates, puerta: rasgos.total.puerta, corners: rasgos.total.corners, dentroArea: rasgos.total.dentroArea,
      peligro: rasgos.peligro, maxRematesEquipo: rasgos.maxRematesEquipo, xg: rasgos.total.xg || null, sinCobertura: rasgos.sinCobertura } : null,
    // cuotaBet365: la que el usuario ve y anota (la ÚNICA forma de tener histórico real de cuotas en directo de Bet365)
    cuotas: { bet365: cuotaBet365, api: cuotaApi },
    apostado: null, resultado: null,
  };
}
const round = (x, d = 3) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));

// log = { version, registros: { [id]: registro } } ; puro: devuelve un log nuevo
export function anadirRegistro(log, reg) {
  const base = log && log.registros ? log : { version: 1, registros: {} };
  if (base.registros[reg.id]) return base;   // un registro por partido (el primero, min 12-15)
  return { ...base, registros: { ...base.registros, [reg.id]: reg } };
}
export function anotarCuota(log, id, cuota, apostado = true) {
  const r = log?.registros?.[String(id)]; if (!r) return log;
  return { ...log, registros: { ...log.registros, [r.id]: { ...r, cuotas: { ...r.cuotas, bet365: Number(cuota) }, apostado } } };
}
export function resolverRegistros(log, items) {
  let out = log;
  for (const it of items || []) {
    const id = String(it?.fixture?.id ?? ''); const r = out?.registros?.[id];
    if (!r || r.resultado) continue;
    const res = resultadoPrimeraParte(it); if (!res.resuelto) continue;
    out = { ...out, registros: { ...out.registros, [id]: { ...r, resultado: res } } };
  }
  return out;
}
export const pendientes = (log) => Object.values(log?.registros || {}).filter((r) => !r.resultado).map((r) => r.id);

// E/S mínima (lo único no puro)
export function leerLog(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { version: 1, registros: {} }; } }
export function guardarLog(file, log) { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(log)); fs.renameSync(tmp, file); }

// ---------- 4. Qué consultar con la cuota que queda ----------
// candidatos: lista ordenada por prob; ya: ids con registro; restantes: consultas que quedan hoy; reserva: para /fixtures?live=all
export function planConsultas({ candidatos, ya = [], restantes, reserva = 30, minMin = 11, minMax = 17, porLote = 20, lotes = true }) {
  const libres = Math.max(0, (restantes ?? 0) - reserva);
  const elegibles = (candidatos || []).filter((c) => !ya.includes(String(c.id)) && c.minuto >= minMin && c.minuto <= minMax);
  if (!libres || !elegibles.length) return { consultas: [], elegibles: elegibles.length };
  if (lotes) {   // /fixtures?ids=a-b-c : 1 consulta por cada 20 partidos
    const ids = elegibles.slice(0, libres * porLote).map((c) => c.id), consultas = [];
    for (let i = 0; i < ids.length; i += porLote) consultas.push(`/fixtures?ids=${ids.slice(i, i + porLote).join('-')}`);
    return { consultas, elegibles: elegibles.length };
  }
  return { consultas: elegibles.slice(0, libres).map((c) => `/fixtures/statistics?fixture=${c.id}`), elegibles: elegibles.length };
}

// ---------- 5. Tabla de calibración (lo que dice la biblioteca vs lo que pasa) ----------
function wilson(k, n, z = 1.645) {
  if (!n) return [null, null];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [round((c - s) / d), round((c + s) / d)];
}
export function tablaCalibracion(log, { tramos = [0.66, 0.70, 0.74, 0.78, 1.01], cortesRemates = [0, 3, 5, 99] } = {}) {
  const R = Object.values(log?.registros || {}).filter((r) => r.resultado && !r.resultado.anulado && r.resultado.gol1T != null);
  const fila = (S) => {
    const n = S.length, k = S.filter((r) => r.resultado.gol1T).length;
    const pred = n ? S.reduce((s, r) => s + (r.biblioteca.prob ?? 0), 0) / n : null;
    const conCuota = S.filter((r) => r.cuotas?.bet365 > 1);
    const beneficio = conCuota.reduce((s, r) => s + (r.resultado.gol1T ? r.cuotas.bet365 - 1 : -1), 0);
    const cuotaMedia = conCuota.length ? conCuota.reduce((s, r) => s + r.cuotas.bet365, 0) / conCuota.length : null;
    return { n, aciertos: k, real: n ? round(k / n) : null, ic90: wilson(k, n), predicho: round(pred), cuotaJusta: k ? round(n / k, 2) : null,
      conCuota: conCuota.length, cuotaMediaBet365: round(cuotaMedia, 2), roi: conCuota.length ? round(beneficio / conCuota.length) : null };
  };
  const porProb = [];
  for (let i = 0; i < tramos.length - 1; i++) {
    const S = R.filter((r) => r.biblioteca.prob >= tramos[i] && r.biblioteca.prob < tramos[i + 1]);
    porProb.push({ tramo: `${Math.round(tramos[i] * 100)}-${Math.min(100, Math.round(tramos[i + 1] * 100))} %`, ...fila(S) });
  }
  const porRemates = [];
  for (let i = 0; i < cortesRemates.length - 1; i++) {
    const S = R.filter((r) => r.directo && !r.directo.sinCobertura && r.directo.remates >= cortesRemates[i] && r.directo.remates < cortesRemates[i + 1]);
    porRemates.push({ remates: `${cortesRemates[i]}-${cortesRemates[i + 1] - 1}`, ...fila(S) });
  }
  // aviso de muestra: con < 200 casos por tramo, diferencias de ±7 puntos son ruido
  return { total: fila(R), porProb, porRemates, aviso: R.length < 200 ? `Sólo ${R.length} casos resueltos: no sacar conclusiones antes de ~200 por tramo` : null };
}

// ---------- 6. Ejemplos comprobables (node registro_directo_borrador.mjs --ejemplo) ----------
export const EJEMPLO_STATS = { response: [
  { team: { id: 10, name: 'Local FC' }, statistics: [{ type: 'Shots on Goal', value: 2 }, { type: 'Shots off Goal', value: 1 }, { type: 'Total Shots', value: 4 },
    { type: 'Blocked Shots', value: 1 }, { type: 'Shots insidebox', value: 3 }, { type: 'Corner Kicks', value: 2 }, { type: 'Ball Possession', value: '58%' }, { type: 'expected_goals', value: '0.41' }] },
  { team: { id: 20, name: 'Visitante CF' }, statistics: [{ type: 'Shots on Goal', value: 0 }, { type: 'Shots off Goal', value: 1 }, { type: 'Total Shots', value: 1 },
    { type: 'Blocked Shots', value: null }, { type: 'Shots insidebox', value: 0 }, { type: 'Corner Kicks', value: 1 }, { type: 'Ball Possession', value: '42%' }] },
] };
export const EJEMPLO_FIXTURE_HT = { fixture: { id: 999, status: { short: 'HT', elapsed: 45 } }, goals: { home: 1, away: 0 }, score: { halftime: { home: 1, away: 0 } },
  events: [{ type: 'Goal', detail: 'Normal Goal', time: { elapsed: 31, extra: null } }] };
if (process.argv[1] && process.argv[1].endsWith('registro_directo_borrador.mjs') && process.argv.includes('--ejemplo')) {
  const r = rasgosEstadisticas(EJEMPLO_STATS);
  let log = anadirRegistro(null, crearRegistro({ candidato: { id: 999, liga: 'X - Liga', local: 'Local FC', visitante: 'Visitante CF', prob: 0.71, ligaP: 0.6, eq: 0.65, n0: 40, racha: 0.7 }, rasgos: r, minuto: 13, ahora: 0 }));
  log = anotarCuota(log, 999, 1.62);
  log = resolverRegistros(log, [EJEMPLO_FIXTURE_HT]);
  console.log(JSON.stringify({ rasgos: r.total, peligro: r.peligro, registro: log.registros['999'], tabla: tablaCalibracion(log).total }, null, 1));
}
