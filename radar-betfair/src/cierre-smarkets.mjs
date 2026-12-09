#!/usr/bin/env node
// Precio de cierre de Smarkets para nuestros picks. El registro de mercados (rama «mercados-registro») guarda fotos de
// todos los mercados de Smarkets de los eventos que empiezan en ≤ 80 min (cada 10 min los de ≤ 20 min). Para cada pick
// de fútbol, tenis, baloncesto o esports del libro (rama «registro-picks») cuyo evento esté en ese registro, busca la
// ÚLTIMA foto antes del inicio y apunta en el pick:
//   cierre_sm = cuota back de cierre del MISMO contrato en Smarkets
//   clv_sm    = cuota tomada / cierre_sm − 1   (positivo = cogimos mejor precio que el cierre)
//   sm        = { evento, mercado, contrato, foto, faltan } para poder comprobar a mano el cruce de nombres.
// El cruce es estricto (un cruce mal hecho ya dio una falsa aprobación): los dos nombres tienen que encajar, el evento
// tiene que empezar cerca de la hora del pick y no puede haber otro evento que encaje igual; si no, el pick se deja sin cierre.
// Los picks del directo no tienen precio de cierre (se toman con el partido en juego).
// Uso: node src/cierre-smarkets.mjs <dir libro de picks> <dir registro de mercados>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { leer, guardar, sincronizar } from './registro.mjs';
import { parecido, tokens } from './liquidador.mjs';

// tipo de pick → deporte de Smarkets (campo «dep» de la foto, o el deporte del enlace /sport/<x>/ en las fotos antiguas)
const DEPORTE = { empate: /football/, valor: /football/, tenis: /tennis/, nba: /basketball/, esports: /esport|counter|dota|league_of_legends|valorant|rocket|overwatch|call_of_duty|rainbow/ };
// tolerancia entre la hora del pick y la de Smarkets (football-data da la hora inglesa aproximada; en tenis la hora es «no antes de»)
const MARGEN_H = { empate: 3, valor: 3, tenis: 12, nba: 3, esports: 4 };
const r2 = (x) => Math.round(x * 100) / 100;
const depDe = (f) => f.dep || (String(f.comp || '').match(/\/sport\/([^/]+)\//) || [])[1] || 'football';
/** [local, visitante] del nombre de Smarkets: «Local vs Visitante» (Europa) o «Visitante at Local» (deportes de EE. UU.). */
export const ladosSm = (nombre) => {
  const n = String(nombre || ''), at = n.split(/\s+at\s+/i);
  if (at.length === 2 && !/\s+vs\.?\s+/i.test(n)) return [at[1].trim(), at[0].trim()];
  const [a, b] = n.split(/\s+(?:vs\.?|v)\s+/i); return b ? [a.trim(), b.trim()] : null;
};
const ladosPick = (p) => { const [a, b] = String(p.partido || '').split(/\s+[–-]\s+/); return b ? [a.trim(), b.trim()] : null; };

// Palabras que comparten muchos equipos: un nombre no encaja solo por ellas («Man City» ≠ «Manchester United»)
const GENERICAS = new Set(('man manchester utd united city real athletic atletico athletico sporting club deportivo union inter internazionale st saint san santa '
  + 'olympique olympic dynamo dinamo racing rapid new north south west east town county rovers wanderers albion academy nacional national '
  + 'independiente universidad universitario red bulls stars star sport sports fc sc ac afc cd ud rcd sd fk sk cf if bk ik de del la los las le el the of '
  + 'team esports gaming').split(' '));
// Filiales, femenino, sub-X: tienen que coincidir en los dos nombres
const MARCA = /\b(u\s?\d{2}|sub\s?\d{2}|women|woman|femenino|feminino|ladies|(?<!\w)w(?!\w)|reserves?|ii|b team|youth|amateur)\b/i;
const pal = (s) => tokens(s).filter((t) => t.length >= 3);
/** Parecido estricto de dos nombres (0 si no encaja): como «parecido», pero exige compartir una palabra propia del equipo
 *  o jugador (no genérica) y que los dos sean (o no) filial/femenino/sub-X. */
export function encaja(a, b) {
  const s = parecido(a, b); if (s < 0.5) return 0;
  const mA = String(a).match(MARCA)?.[0]?.toLowerCase().replace(/\s/g, ''), mB = String(b).match(MARCA)?.[0]?.toLowerCase().replace(/\s/g, '');
  if (mA !== mB) return 0;
  const A = pal(a), B = pal(b), ok = (x, y) => x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
  const pA = A.filter((x) => !GENERICAS.has(x)), pB = B.filter((x) => !GENERICAS.has(x));
  // nombres hechos solo de palabras genéricas («Manchester United», «Inter»): tienen que ser las mismas palabras
  if (!pA.length || !pB.length) return !pA.length && !pB.length && A.length === B.length && A.every((x) => B.includes(x)) ? 1 : 0;
  return pA.some((x) => pB.some((y) => ok(x, y))) ? s : 0;
}

/** Lee las fotos del registro de los días alrededor de los picks. */
export function leerFotos(dirReg, dias) {
  const out = [];
  for (const d of [...new Set(dias)].sort()) {
    const f = path.join(dirReg, 'fotos', `${d}.jsonl.gz`); if (!fs.existsSync(f)) continue;
    for (const l of zlib.gunzipSync(fs.readFileSync(f)).toString().split('\n')) if (l.trim()) { try { out.push(JSON.parse(l)); } catch {} }
  }
  return out;
}

/** Evento de Smarkets del pick: { ev, nombre, inicio, invertido } o null si no encaja sin dudas. */
export function emparejar(p, fotos) {
  const L = ladosPick(p), re = DEPORTE[p.tipo]; if (!L || !re) return null;
  const t0 = Date.parse(p.inicio), margen = (MARGEN_H[p.tipo] || 3) * 3600000; if (!Number.isFinite(t0)) return null;
  const cand = new Map();
  for (const f of fotos) {
    if (cand.has(f.ev) || !re.test(depDe(f)) || Math.abs(Date.parse(f.inicio) - t0) > margen) continue;
    const S = ladosSm(f.nombre); if (!S) continue;
    const directo = [encaja(L[0], S[0]), encaja(L[1], S[1])];
    // en tenis y esports el orden de los nombres no significa local/visitante: se acepta al revés
    const reves = p.tipo === 'tenis' || p.tipo === 'esports' ? [encaja(L[0], S[1]), encaja(L[1], S[0])] : [0, 0];
    const [s, inv] = Math.min(...reves) > Math.min(...directo) ? [reves, true] : [directo, false];
    // los dos nombres tienen que encajar y al menos uno del todo (evita «Man City» ↔ «Man United» con el mismo rival a medias)
    if (Math.min(...s) >= 0.5 && s[0] + s[1] >= 1.5) cand.set(f.ev, { ev: f.ev, nombre: f.nombre, inicio: f.inicio, invertido: inv, nota: s[0] + s[1] });
  }
  const xs = [...cand.values()].sort((a, b) => b.nota - a.nota);
  if (!xs.length || (xs[1] && xs[1].nota >= xs[0].nota)) return null;   // nada, o empate entre dos eventos: no se adivina
  return xs[0];
}

// «Full-time result» (fútbol), «Match winner» (tenis), «Winner» (esports), «Winner (including overtime)» (baloncesto)
const GANADOR = /^(full[- ]time result|match odds|winner|match winner|moneyline|money line)(\s*\(including overtime\))?$/i;
const num = (s) => Number(String(s).replace(',', '.'));
/** Contrato de la foto que corresponde a la selección del pick: { mercado, contrato, back } o null. */
export function contratoDe(p, foto, par) {
  const S = ladosSm(foto.nombre); if (!S) return null;
  const merc = foto.merc || [];
  const unoDe = (m, nombre) => {          // el contrato cuyo nombre encaja con «nombre» claramente mejor que con el otro lado
    const cs = (m.c || []).filter((c) => !/^(draw|tie|empate)$/i.test(c.n || ''));
    const pt = cs.map((c) => [c, parecido(nombre, c.n)]).sort((a, b) => b[1] - a[1]);
    return pt[0] && pt[0][1] >= 0.5 && (!pt[1] || pt[1][1] < pt[0][1]) ? pt[0][0] : null;
  };
  const ganador = merc.filter((m) => GANADOR.test(String(m.n || '').trim()));
  if (p.tipo === 'empate') {
    for (const m of ganador) { const c = (m.c || []).find((x) => /^(draw|tie)$/i.test(x.n || '') || x.s === 'draw'); if (c) return { m, c }; }
    return null;
  }
  if (p.tipo === 'valor' || p.tipo === 'tenis' || p.tipo === 'esports') {
    let quien;
    if (p.tipo === 'valor') quien = p.resolver?.lado === 'H' ? p.resolver?.local : p.resolver?.lado === 'A' ? p.resolver?.visitante : null;
    else quien = String(p.seleccion || '').replace(/^Gana\s+/i, '').replace(/\s*\([12X]\)\s*$/, '').trim() || p.resolver?.jugador;
    if (!quien) return null;
    // el nombre elegido tiene que ser el del lado correcto del evento emparejado
    const L = ladosPick(p); const lado = parecido(quien, L?.[0]) >= parecido(quien, L?.[1]) ? 0 : 1;
    const esperado = S[par.invertido ? 1 - lado : lado];
    for (const m of ganador) {
      if (p.tipo === 'valor' && !(m.c || []).some((x) => /^(draw|tie)$/i.test(x.n || '') || x.s === 'draw')) continue;   // 1X2, no «sin empate»
      const c = unoDe(m, quien); if (!c || parecido(c.n, esperado) < 0.5 || unoDe(m, esperado) !== c) continue;
      // si Smarkets marca el lado (home/away), tiene que ser el mismo que el del pick
      const ladoSm = (par.invertido ? 1 - lado : lado) === 0 ? 'home' : 'away';
      if (/^(home|away)$/.test(c.s || '') && c.s !== ladoSm) continue;
      return { m, c };
    }
    return null;
  }
  if (p.tipo === 'nba') {
    const x = p.resolver || {};
    if (x.mercado === 'total' && Number.isFinite(+x.linea)) {
      for (const m of merc) {
        const mm = String(m.n || '').match(/^over\/under\s+([\d.,]+)(\s+points)?(\s*\(.*\))?$/i);
        if (!mm || num(mm[1]) !== +x.linea) continue;
        const c = (m.c || []).find((k) => (x.lado === 'OVER' ? /^over/i : /^under/i).test(k.n || k.s || '')); if (c) return { m, c };
      }
    }
    return null;   // hándicaps: Smarkets nombra las líneas de otra forma; mejor sin cierre que con uno dudoso
  }
  return null;
}

/** Calcula cierre_sm/clv_sm de los picks (los modifica) y devuelve la lista de picks tocados. */
export function calcularCierres(picks, fotos, ahora = Date.now(), log = () => {}) {
  const tocados = [];
  for (const p of picks) {
    if (p.cierre_sm || !DEPORTE[p.tipo] || !(Date.parse(p.inicio) < ahora)) continue;
    const par = emparejar(p, fotos); if (!par) continue;
    const previas = fotos.filter((f) => f.ev === par.ev && Date.parse(f.t) < Date.parse(f.inicio)).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
    let hallado = null;
    for (const f of previas) { const x = contratoDe(p, f, par); if (x?.c?.back > 1) { hallado = { f, ...x }; break; } }
    if (!hallado) { log(`  sin contrato: ${p.partido} | ${p.seleccion} ↔ ${par.nombre}`); continue; }
    const tomada = +(p.cuotaTomada || p.cuota); if (!(tomada > 1)) continue;
    p.cierre_sm = hallado.c.back;
    p.clv_sm = Math.round((tomada / hallado.c.back - 1) * 10000) / 10000;
    p.sm = { evento: par.nombre, inicio: par.inicio, mercado: hallado.m.n, contrato: hallado.c.n, foto: hallado.f.t, faltan: hallado.f.faltan };
    log(`  ${p.partido} | ${p.seleccion} @${tomada} ↔ ${par.nombre} · ${hallado.m.n} · ${hallado.c.n} @${p.cierre_sm} (${hallado.f.faltan} min antes) → CLV ${(p.clv_sm * 100).toFixed(1)} %`);
    tocados.push(p);
  }
  return tocados;
}

/** Resumen del CLV de Smarkets en el libro: n y media por tipo. */
export function resumenClv(picks) {
  const por = {};
  for (const p of picks) if (Number.isFinite(p.clv_sm)) (por[p.tipo] ||= []).push(p.clv_sm);
  return Object.fromEntries(Object.entries(por).map(([k, v]) => [k, { n: v.length, media: r2(v.reduce((s, x) => s + x, 0) / v.length * 100), positivos: v.filter((x) => x > 0).length }]));
}

async function main() {
  const [dirPicks = 'registro', dirReg = 'reg'] = process.argv.slice(2);
  const picks = leer(dirPicks);
  const dias = [];
  for (const p of picks) {
    if (p.cierre_sm || !DEPORTE[p.tipo]) continue;
    const t = Date.parse(p.inicio); if (!Number.isFinite(t)) continue;
    for (const k of [-1, 0, 1]) dias.push(new Date(t + k * 86400000).toISOString().slice(0, 10));
  }
  const fotos = leerFotos(dirReg, dias);
  console.log(`cierre Smarkets: picks ${picks.length} · fotos leídas ${fotos.length}`);
  const tocados = calcularCierres(picks, fotos, Date.now(), console.log);
  for (const p of tocados) guardar(p);
  console.log(`cierre Smarkets: picks con cierre nuevo ${tocados.length} · CLV por tipo ${JSON.stringify(resumenClv(picks))}`);
  if (tocados.length) sincronizar(dirPicks, `Cierre de Smarkets en ${tocados.length} picks`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
