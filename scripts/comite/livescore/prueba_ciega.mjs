// Prueba a ciegas de las ligas de LiveScore (ls.*): la tabla se amplía SOLO con partidos anteriores al corte y se mide
// en los posteriores. Para cada partido con exactamente 2 goles en algún minuto 22-26 (el primero), se calcula la cuota
// mínima que pediría el aviso y se apuesta justo a esa cuota (el peor caso: Bet365 suele pagar algo más).
// Uso: node prueba_ciega.mjs historial_livescore.jsonl 2026-07-01 salida.json
import fs from 'node:fs';
import { ampliar } from '../../../radar-betfair/src/historial-directo.mjs';
import { tablaDirecto } from '../../../radar-betfair/src/ficha.mjs';
import { cuotaMinima } from '../../../radar-betfair/src/directo-espn.mjs';

const [, , ent, corte = '2026-07-01', sal] = process.argv;
const NO = /friendl|amistos|club friendlies|simulated|esoccer|virtual/i;
const filas = fs.readFileSync(ent, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((f) => !NO.test(f.nombre));
const FIN = process.env.FIN || '9999';
const tr = filas.filter((f) => f.fecha < corte), te = filas.filter((f) => f.fecha >= corte && f.fecha < FIN);
const T = tablaDirecto();
// la prueba parte de la tabla SIN ligas de LiveScore (si no, las ya metidas con toda la historia contaminarían la prueba)
for (const k of Object.keys(T.ligas)) if (k.startsWith('ls.')) { delete T.ligas[k]; delete T.desplazamiento[k]; }
const antes = new Set(Object.keys(T.ligas));
const inf = ampliar(T, tr);
if (process.env.COLCHON) T.colchon_menor = Number(process.env.COLCHON);
const nuevas = Object.keys(inf).filter((k) => T.ligas[k] && !antes.has(k));
const casos = [];
for (const f of te) {
  if (!T.ligas[f.liga] || antes.has(f.liga)) continue;
  for (let m = 22; m <= 26; m++) {
    if (f.m1.filter((t) => t <= m).length !== 2) continue;
    if (f.m1.filter((t) => t <= m - 1).length === 2 && m > 22) break;   // ya tenía 2 antes: el aviso fue en el primero
    const dif = f.e1 ? Math.abs([...f.e1.slice(0, 2)].filter((c) => c === 'l').length * 2 - 2) : 0;
    const q = cuotaMinima(m, false, f.liga, dif); if (!q) break;
    casos.push({ liga: f.liga, nombre: f.nombre, q, y: f.ht >= 3 ? 1 : 0, menor: !!T.ligas[f.liga].menor }); break;
  }
}
const res = (cs) => cs.length ? { casos: cs.length, aciertos: +(100 * cs.reduce((s, c) => s + c.y, 0) / cs.length).toFixed(1),
  cuota_media: +(cs.reduce((s, c) => s + c.q, 0) / cs.length).toFixed(2), roi_a_cuota_minima: +(100 * cs.reduce((s, c) => s + (c.y ? c.q - 1 : -1), 0) / cs.length).toFixed(1) } : null;
// por mes de la prueba, para ver el volumen
const meses = (new Set(te.map((f) => f.fecha.slice(0, 7)))).size;
const out = { corte, filas_entreno: tr.length, filas_prueba: te.length, ligas_nuevas: nuevas.length,
  menores: nuevas.filter((k) => T.ligas[k].menor).length, total: res(casos), solo_menores: res(casos.filter((c) => c.menor)),
  completas: res(casos.filter((c) => !c.menor)), avisos_por_mes: +(casos.length / Math.max(1, meses)).toFixed(1) };
// remuestreo para el intervalo del ROI
const rs = []; for (let b = 0; b < 2000; b++) { let s = 0; for (let i = 0; i < casos.length; i++) { const c = casos[(Math.random() * casos.length) | 0]; s += c.y ? c.q - 1 : -1; } rs.push(100 * s / casos.length); }
rs.sort((a, b) => a - b); out.roi_ic90 = [+rs[100].toFixed(1), +rs[1900].toFixed(1)];
console.log(JSON.stringify(out, null, 1));
if (sal) fs.writeFileSync(sal, JSON.stringify({ ...out, casos_por_liga: Object.fromEntries(Object.entries(Object.groupBy(casos, (c) => c.nombre)).map(([k, v]) => [k, res(v)]).sort((a, b) => b[1].casos - a[1].casos)) }, null, 1));
