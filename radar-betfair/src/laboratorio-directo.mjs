// Laboratorio en directo (10/12/2026, scripts/comite/laboratorio_directo/): estados aprobados con precios REALES de Polymarket
// (operaciones de quien toma, data-api v2; 15.555 partidos jul-dic 2026) y ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %.
// SOLO EN PAPEL: se apuntan en el libro (papel: true, importe 0), no se manda Telegram ni se apuesta, hasta que el vigilante
// tenga resultados reales suficientes.
//   · LAB_SIN_GOLES: «Menos de k,5 goles del partido» con k = 1, 2 o 3 goles, min 76-89 (no habrá más goles).
//     Ciego: Menos de 2,5 con 2 goles min 86-90 n 368 ROI +14,0 % z 2,36; Menos de 1,5 con 1 gol min 86-90 n 391 +9,1 % z 2,19;
//     Menos de 3,5 con 3 goles min 81-85 n 433 +9,2 % z 2,12; Menos de 2,5 con 2 goles min 76-80 n 424 +12,7 % z 2,40.
//   · LAB_HT_SIN_GOL: «1ª parte Menos de 0,5» con 0-0, min 26-30. Ciego n 344 ROI +9,3 % z 1,82.
// Cuota mínima = 1,03 / probabilidad justa del modelo B (minuto y marcador exactos; columna «goleadora» en las ligas goleadoras).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

let TABLA = null;
export function tablaLab() {
  if (!TABLA) TABLA = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./datos/laboratorio_directo.json', import.meta.url)), 'utf8'));
  return TABLA;
}
const clave = (gl, gv) => `${Math.max(gl, gv)}-${Math.min(gl, gv)}`;
/** Estado del laboratorio para un partido en juego ({parte, minuto, gl, gv}) o null. */
export function estadoLab(p, goleadora = false) {
  const T = tablaLab(), col = goleadora ? 'goleadora' : 'normal', k = p.gl + p.gv, m = Math.floor(Number(p.minuto));
  if (p.parte === 2 && m >= 76 && m <= 89 && k >= 1 && k <= 3) {
    const f = T.sin_mas_goles[col]?.[String(m)]?.[clave(p.gl, p.gv)];
    if (!f) return null;
    return { especialista: 'LAB_SIN_GOLES', mercado: 'ft', linea: k + 0.5, seleccion: `Menos de ${k},5 goles del partido`, cuota: f.minima, justa: f.justa };
  }
  if (p.parte === 1 && m >= 26 && m <= 30 && k === 0) {
    const f = T.ht_menos05[col]?.[String(m)];
    if (!f) return null;
    return { especialista: 'LAB_HT_SIN_GOL', mercado: 'ht', linea: 0.5, seleccion: '1ª parte: Menos de 0,5 goles', cuota: f.minima, justa: f.justa };
  }
  return null;
}
/** Candidatos del laboratorio (sin los ya apuntados). */
export function candidatosLab(partidos, enviados = {}, goleadoras = new Set()) {
  const out = [];
  for (const p of partidos) {
    const e = estadoLab(p, goleadoras.has(p.liga));
    if (e && !enviados[`lab-${e.especialista}-${p.id}`]) out.push({ ...p, lab: e });
  }
  return out;
}
/** Ficha del libro, SIEMPRE en papel. */
export function deLaboratorio(p, ahora = new Date()) {
  const e = p.lab;
  return { id: `lab-${e.especialista}-${p.liga}-${p.id}`, tipo: 'directo_lab', especialista: e.especialista, papel: true, importe: 0,
    enviado: ahora.toISOString(), inicio: ahora.toISOString(), partido: `${p.local} – ${p.visitante}`,
    seleccion: `${e.seleccion} (iba ${p.gl}-${p.gv}, min ${p.minuto})`, cuota: e.cuota, estado: 'pendiente',
    resolver: { liga: p.liga, evento: String(p.id), dia: ahora.toISOString().slice(0, 10), minuto: p.minuto, mercado: e.mercado, linea: e.linea } };
}
/** Veredicto: goles totales al final (mercado ft) o al descanso (mercado ht) frente a la línea. */
export function veredictoLab(R, final, descanso) {
  const g = R.mercado === 'ht' ? descanso : final;
  if (!g) return null;
  const t = g[0] + g[1];
  return { estado: t < R.linea ? 'ganada' : 'perdida', marcador: `${g[0]}-${g[1]}${R.mercado === 'ht' ? ' al descanso' : ''}`, detalle: `${t} goles (línea ${String(R.linea).replace('.', ',')})` };
}
export function textoLab(p) {
  const e = p.lab, c2 = (x) => x.toFixed(2).replace('.', ',');
  return `📝 SOLO PAPEL · ${e.especialista} · ${p.nombreLiga || p.liga} · min ${p.minuto} · ${p.local} ${p.gl}-${p.gv} ${p.visitante} → ${e.seleccion} a ≥ ${c2(e.cuota)} (justa ${c2(e.justa)})`;
}
