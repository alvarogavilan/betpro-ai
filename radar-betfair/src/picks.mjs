// Picks del día: partidos de las próximas horas con más probabilidad de gol en la 1ª parte,
// cuota aproximada de Bet365 y minuto en el que, si sigue 0-0, la cuota en directo llega a tu rango.
// Base: cuotas prepartido Más/Menos 2.5 (football-data.co.uk) con el reparto calibrado en el backtest
// (45 % de los goles en la 1ª parte), más un ajuste pequeño con la biblioteca propia.
// Uso: node src/picks.mjs <biblioteca.json> [salida.json] [horas]
import fs from 'node:fs';
import { lambdaFromOverUnder25 } from './model.mjs';
import { sameTeam } from './live.mjs';

export const FIXTURES_URL = 'https://www.football-data.co.uk/fixtures.csv';
const MARGEN = 1.06; // margen aproximado de Bet365 en mercados de gol
const LIGAS = { E0: 'Inglaterra - Premier League', E1: 'Inglaterra - Championship', E2: 'Inglaterra - League One', E3: 'Inglaterra - League Two',
  EC: 'Inglaterra - National League', SC0: 'Escocia - Premiership', SC1: 'Escocia - Championship', SC2: 'Escocia - League One', SC3: 'Escocia - League Two',
  D1: 'Alemania - Bundesliga', D2: 'Alemania - 2. Bundesliga', I1: 'Italia - Serie A', I2: 'Italia - Serie B', SP1: 'España - LaLiga', SP2: 'España - Segunda División',
  F1: 'Francia - Ligue 1', F2: 'Francia - Ligue 2', N1: 'Países Bajos - Eredivisie', B1: 'Bélgica - Pro League', P1: 'Portugal - Primeira Liga', T1: 'Turquía - Süper Lig', G1: 'Grecia - Super League' };

export function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split(',');
  return lines.map((l) => { const v = l.split(','); return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ''])); });
}

/** Fecha y hora del CSV (hora de Reino Unido) a Date. */
export function kickoff(date, time) {
  const [d, m, y] = date.split('/').map(Number);
  const [hh, mm] = (time || '15:00').split(':').map(Number);
  // Hora de Reino Unido: UTC en invierno, UTC+1 en verano (último domingo de marzo a último domingo de octubre).
  const lastSun = (month) => { const x = new Date(Date.UTC(y, month + 1, 0)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x; };
  const utc = Date.UTC(y, m - 1, d, hh, mm);
  const bst = utc >= lastSun(2).getTime() + 3600_000 && utc < lastSun(9).getTime() + 3600_000;
  return new Date(utc - (bst ? 3600_000 : 0));
}

const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) && n > 1 ? n : null; };

// Fracción de los goles de la 1ª parte que llegan DESPUÉS de cada minuto (0..45), medida con el minuto real de
// 23.504 partidos (Transfermarkt x football-data, 2019-2022). Los goles se concentran al final de la 1ª parte.
export const RESTO_1T = [1.0, 0.9912, 0.9781, 0.9613, 0.9439, 0.9235, 0.9024, 0.8814, 0.8611, 0.8414, 0.8202, 0.8004, 0.7808, 0.7583, 0.7349, 0.7139,
  0.6936, 0.6721, 0.6516, 0.6298, 0.6084, 0.5871, 0.5658, 0.5448, 0.5236, 0.5019, 0.4824, 0.4601, 0.4387, 0.415, 0.3928, 0.3713, 0.347, 0.3259, 0.3017,
  0.2799, 0.259, 0.2368, 0.2141, 0.1915, 0.1685, 0.1467, 0.1238, 0.1, 0.0749, 0.0];
export const PARTE_1T = 0.441; // goles reales de la 1ª parte / goles esperados por Bet365
/** Minuto (con 0-0) en que la cuota en directo de "gol en la 1ª parte" llega a `objetivo`. */
export function minutoParaCuota(lam1H, objetivo) {
  for (let m = 0; m <= 40; m++) {
    const p = 1 - Math.exp(-lam1H * RESTO_1T[m]);
    if (1 / (p * MARGEN) >= objetivo) return m;
  }
  return null;
}

export function findTeam(lib, name) {
  for (const l of lib?.ligas || []) for (const t of l.equipos || []) if (sameTeam(name, t.nombre)) return t;
  return null;
}

export function buildPicks(fixtures, lib, { now = new Date(), horas = 36, max = 10 } = {}) {
  const out = [];
  for (const f of fixtures) {
    const ko = kickoff(f.Date, f.Time);
    if (ko < now || ko - now > horas * 3600_000) continue;
    const over = num(f['Avg>2.5']) || num(f['B365>2.5']), under = num(f['Avg<2.5']) || num(f['B365<2.5']);
    const lam = lambdaFromOverUnder25(over, under);
    if (!lam) continue;
    let lam1H = PARTE_1T * lam;
    // Ajuste pequeño con la biblioteca: % de partidos con gol en la 1ª parte de cada equipo (si hay 10+ partidos).
    const h = findTeam(lib, f.HomeTeam), a = findTeam(lib, f.AwayTeam);
    const pp = [h?.primeraParte, a?.primeraParte].filter((x) => x && x.pj >= 10);
    let ajuste = null;
    if (pp.length) {
      const pLib = pp.reduce((s, x) => s + x.pctGol1T, 0) / pp.length / 100;
      const lamLib = -Math.log(1 - Math.min(0.95, pLib));
      lam1H = 0.8 * lam1H + 0.2 * lamLib;
      ajuste = Math.round(pLib * 100);
    }
    const p1H = 1 - Math.exp(-lam1H);
    out.push({
      liga: LIGAS[f.Div] || f.Div, partido: `${f.HomeTeam} - ${f.AwayTeam}`, inicio: ko.toISOString(),
      golesEsperados: Math.round(lam * 100) / 100, prob1T: Math.round(p1H * 1000) / 1000,
      cuota1TAprox: Math.round((1 / (p1H * MARGEN)) * 100) / 100,
      cuotaMas25: num(f['B365>2.5']), probPartido: Math.round((1 - Math.exp(-lam)) * 1000) / 1000,
      minutoCuota144: minutoParaCuota(lam1H, 1.44), minutoCuota150: minutoParaCuota(lam1H, 1.50), minutoCuota160: minutoParaCuota(lam1H, 1.60),
      // Prueba a ciegas 2022-2026 (13.360 partidos): solo con 75 %+ según Bet365 la realidad supera a la casa (+4 puntos); entrar a 1.50-1.60.
      apta: p1H >= 0.75,
      bibliotecaPctGol1T: ajuste,
    });
  }
  return out.sort((x, y) => y.prob1T - x.prob1T).slice(0, max);
}

// ---------- Mismo criterio que los avisos de Telegram (método probado con la biblioteca fc.json) ----------
const PAIS_DIV = { E: 'England', SC: 'Scotland', D: 'Germany', I: 'Italy', SP: 'Spain', F: 'France', N: 'Netherlands', B: 'Belgium', P: 'Portugal', T: 'Turkey', G: 'Greece' };
export async function marcarMetodo(picks, fixtures, { max = 15, fcFile = new URL('../analizador/fc.json', import.meta.url) } = {}) {
  const A = await import('./alertas-directo.mjs');
  const B = A.cargarBiblioteca(fcFile);
  const porPartido = new Map(fixtures.map((f) => [`${f.HomeTeam} - ${f.AwayTeam}`, f]));
  for (const p of picks) {
    const f = porPartido.get(p.partido); const pais = f ? PAIS_DIV[(f.Div || '').replace(/\d+$/, '')] : null;
    const a = f && A.buscarEquipo(B, f.HomeTeam, pais), b = f && A.buscarEquipo(B, f.AwayTeam, pais);
    const r = a != null && b != null ? A.probabilidad(B, a, b, 12) : null;
    p.metodo = r ? { prob: Math.round(r.prob * 1000) / 1000, liga: Math.round((r.ligaP || 0) * 1000) / 1000, ligaApta: !!r.ligaApta, n: r.n0 } : null;
    // Avisará si, con 0-0 entre el minuto 6 y el 20, el método da 66 %+ en liga apta (exactamente lo que comprueba el aviso de Telegram)
    p.avisara = !!(r && r.prob >= 0.66 && r.ligaApta);
  }
  return picks.sort((x, y) => (y.avisara - x.avisara) || ((y.metodo?.prob ?? 0) - (x.metodo?.prob ?? 0)) || (y.prob1T - x.prob1T)).slice(0, max);
}

// ---------- «Casi nunca falla»: reglas validadas a ciegas con 7,9 millones de apuestas ficticias (scripts/casi-nunca) ----------
export const REGLAS_SEGURAS = JSON.parse(fs.readFileSync(new URL('./seguras.json', import.meta.url), 'utf8'));
const banda = (x, cortes, nombres) => { for (let i = 0; i < cortes.length; i++) if (x < cortes[i]) return nombres[i]; return nombres[nombres.length - 1]; };
export function contextoPartido(f) {
  const H = num(f.B365H), D = num(f.B365D), A = num(f.B365A), O = num(f['B365>2.5']), U = num(f['B365<2.5']);
  if (!H || !D || !A || !O || !U) return null;
  const lam = lambdaFromOverUnder25(O, U);
  const pfav = Math.max(1 / H, 1 / A) / (1 / H + 1 / D + 1 / A);
  return { div: f.Div, lam, pfav, fav: H <= A ? f.HomeTeam : f.AwayTeam,
    goles: banda(lam, [2.2, 2.6, 3.0, 3.4], ['goles esp. <2.2', 'goles esp. 2.2-2.6', 'goles esp. 2.6-3.0', 'goles esp. 3.0-3.4', 'goles esp. 3.4+']),
    favorito: banda(pfav, [0.45, 0.55, 0.65, 0.75], ['favorito <45 %', 'favorito 45-55 %', 'favorito 55-65 %', 'favorito 65-75 %', 'favorito 75 %+']) };
}
/** Para cada partido de las próximas horas, la regla más segura que cumple (si hay). */
export function buildSeguras(fixtures, { now = new Date(), horas = 36, max = 10, reglas = REGLAS_SEGURAS } = {}) {
  const out = [];
  for (const f of fixtures) {
    const ko = kickoff(f.Date, f.Time);
    if (ko < now || ko - now > horas * 3600_000) continue;
    const c = contextoPartido(f); if (!c) continue;
    const r = reglas.find((x) => (x.liga === '*' || x.liga === c.div) && (x.goles === '*' || x.goles === c.goles) && (x.favorito === '*' || x.favorito === c.favorito));
    if (!r) continue;
    const mercado = r.mercado === 'El favorito marca' ? `Marca ${c.fav}` : r.mercado;
    out.push({ liga: LIGAS[f.Div] || f.Div, partido: `${f.HomeTeam} - ${f.AwayTeam}`, inicio: ko.toISOString(), mercado,
      acierto: r.acierto, fallosHistoricos: `${r.fallos} de ${r.apuestas}`, cuotaMinima: Math.round(10000 / r.acierto) / 100, regla: r.patron });
  }
  return out.sort((x, y) => y.acierto - x.acierto).slice(0, max);
}

// ---------- Valor: Bet365 paga >= 3 % más que el precio justo de Pinnacle (la estrategia que aguanta 2020-2026) ----------
// Prueba a ciegas 1X2: Bet365 sola +8.002 € en 1.890 apuestas (+4,2 %); Bet365 + William Hill +17.228 € (+6,8 %).
export function buildValor(fixtures, { now = new Date(), horas = 36, umbral = 0.03 } = {}) {
  const out = [];
  for (const f of fixtures) {
    const ko = kickoff(f.Date, f.Time);
    if (ko < now || ko - now > horas * 3600_000) continue;
    // Solo Pinnacle (PS*). Desde 2026-27 la columna PP* de football-data es Paddy Power (margen ~7 %), NO Pinnacle:
    // compararse con ella no es valor. Sin Pinnacle no se marca ninguna apuesta.
    const P = ['PSH', 'PSD', 'PSA'].map((k) => num(f[k]));
    const B = ['B365H', 'B365D', 'B365A'].map((k) => num(f[k]));
    if (P.includes(null) || B.includes(null)) continue;
    const inv = P.map((x) => 1 / x), t = inv.reduce((a, b) => a + b, 0);
    ['1', 'X', '2'].forEach((m, i) => {
      const prob = inv[i] / t, ventaja = B[i] * prob - 1;
      if (ventaja >= umbral && B[i] <= 10) out.push({ liga: LIGAS[f.Div] || f.Div, partido: `${f.HomeTeam} - ${f.AwayTeam}`, inicio: ko.toISOString(),
        apuesta: m === '1' ? `Gana ${f.HomeTeam}` : m === '2' ? `Gana ${f.AwayTeam}` : 'Empate', mercado: m, cuotaBet365: B[i],
        cuotaJusta: Math.round(100 / prob) / 100, ventaja: Math.round(ventaja * 1000) / 10 });
    });
  }
  return out.sort((a, b) => b.ventaja - a.ventaja);
}
export function evaluarValor(valor = [], rows) {
  for (const p of valor) {
    if (p.acierto != null) continue;
    const [home, away] = p.partido.split(' - '); const dia = new Date(p.inicio).toISOString().slice(0, 10);
    const r = rows.find((x) => { const [d, m, y] = (x.Date || '').split('/'); return y && Math.abs(new Date(`${y.length === 2 ? '20' + y : y}-${m}-${d}`) - new Date(dia)) <= 86400_000 && sameTeam(x.HomeTeam, home) && sameTeam(x.AwayTeam, away); });
    if (r && r.FTR) { p.acierto = ({ H: '1', D: 'X', A: '2' })[r.FTR] === p.mercado; p.beneficio = p.acierto ? Math.round((p.cuotaBet365 - 1) * 100) : -100; }
  }
  return valor;
}


// ---------- Comprobar picks pasados con el resultado al descanso ----------
export const DIVS = Object.keys(LIGAS);
export const temporadaCodigo = (d) => { const y = d.getUTCFullYear() % 100, m = d.getUTCMonth(); const a = m >= 6 ? y : y - 1; return `${String(a).padStart(2, '0')}${String(a + 1).padStart(2, '0')}`; };

/** Marca cada pick con acierto true/false (gol antes del descanso) si el resultado ya está publicado. */
export function evaluarPicks(picks, resultRows) {
  for (const p of picks) {
    if (p.acierto != null) continue;
    const [home, away] = p.partido.split(' - ');
    const dia = new Date(p.inicio).toISOString().slice(0, 10);
    const r = resultRows.find((x) => {
      const [d, m, y] = (x.Date || '').split('/');
      const iso = `${y.length === 2 ? '20' + y : y}-${m}-${d}`;
      return Math.abs(new Date(iso) - new Date(dia)) <= 86400_000 && sameTeam(x.HomeTeam, home) && sameTeam(x.AwayTeam, away);
    });
    if (r && r.HTHG !== '' && r.HTAG !== '') { p.marcadorDescanso = `${r.HTHG}-${r.HTAG}`; p.acierto = Number(r.HTHG) + Number(r.HTAG) > 0; }
  }
  return picks;
}

/** ¿Se cumplió una apuesta «segura»? null si el resultado no tiene el dato. */
export function cumpleSegura(mercado, r) {
  const n = (k) => (r[k] === '' || r[k] == null ? NaN : Number(r[k]));
  const g = n('FTHG') + n('FTAG'), g2 = g - n('HTHG') - n('HTAG'), c = n('HC') + n('AC'), y = n('HY') + n('AY');
  const m = mercado.match(/^(Más|Menos) de (\d+\.5) (goles|córners|amarillas)$/);
  let v = NaN;
  if (m) { const x = { goles: g, 'córners': c, amarillas: y }[m[3]]; v = m[1] === 'Más' ? x > Number(m[2]) : x < Number(m[2]); }
  else if (mercado === '2ª parte menos de 3.5 goles') v = g2 < 3.5;
  else if (mercado.startsWith('Marca ')) { const t = mercado.slice(6); v = sameTeam(t, r.HomeTeam) ? n('FTHG') > 0 : n('FTAG') > 0; }
  return typeof v === 'boolean' && !Number.isNaN(m ? ({ goles: g, 'córners': c, amarillas: y }[m[3]]) : g) ? v : null;
}
export function evaluarSeguras(seguras = [], resultRows) {
  for (const p of seguras) {
    if (p.acierto_real != null) continue;
    const [home, away] = p.partido.split(' - ');
    const dia = new Date(p.inicio).toISOString().slice(0, 10);
    const r = resultRows.find((x) => { const [d, m, y] = (x.Date || '').split('/'); return y && Math.abs(new Date(`${y.length === 2 ? '20' + y : y}-${m}-${d}`) - new Date(dia)) <= 86400_000 && sameTeam(x.HomeTeam, home) && sameTeam(x.AwayTeam, away); });
    if (r) { const v = cumpleSegura(p.mercado, r); if (v != null) p.acierto_real = v; }
  }
  return seguras;
}

export async function resultadosTemporada(fecha = new Date(), fetchImpl = globalThis.fetch) {
  const rows = [];
  for (const d of DIVS) {
    const res = await fetchImpl(`https://www.football-data.co.uk/mmz4281/${temporadaCodigo(fecha)}/${d}.csv`);
    if (res.ok) rows.push(...parseCsv(await res.text()));
  }
  return rows;
}


// ---------- Uso por línea de comandos (al final: así DIVS y LIGAS ya están definidos) ----------
if (process.argv[1] && process.argv[1].endsWith('picks.mjs') && process.argv[2] === '--evaluar') {
  const file = process.argv[3];
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  resultadosTemporada(new Date(data.picks[0]?.inicio || data.seguras?.[0]?.inicio || Date.now())).then((rows) => { evaluarPicks(data.picks, rows); evaluarSeguras(data.seguras, rows); evaluarValor(data.valor, rows); for (const v of data.valor || []) console.log(`VALOR ${v.partido} · ${v.apuesta}: ${v.acierto == null ? 'sin resultado' : (v.acierto ? 'GANADA' : 'perdida')} (${v.beneficio ?? 0} €)`); for (const s of data.seguras || []) console.log(`SEGURA ${s.partido} · ${s.mercado}: ${s.acierto_real == null ? 'sin resultado' : (s.acierto_real ? 'CUMPLIDA' : 'FALLADA')}`); fs.writeFileSync(file, JSON.stringify(data, null, 1)); console.log(data.picks.map((p) => `${p.partido}: ${p.acierto == null ? 'sin resultado' : (p.acierto ? 'GOL 1ª parte' : '0-0 al descanso')}`).join('\n')); });
} else if (process.argv[1] && process.argv[1].endsWith('picks.mjs')) {
  const lib = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null;
  const horas = Number(process.argv[4] || 36);
  fetch(FIXTURES_URL).then((r) => r.text()).then(async (t) => {
    const todos = buildPicks(parseCsv(t), lib, { horas, max: 1000 });
    const fx = parseCsv(t);
    const picks = await marcarMetodo(todos, fx);
    const seguras = buildSeguras(fx, { horas });
    const valor = buildValor(fx, { horas });
    const res = { generado: new Date().toISOString(), horas, fuente: 'football-data.co.uk (cuotas prepartido) + biblioteca BetPro', picks, seguras, valor };
    for (const v of valor) console.log(`VALOR · ${v.partido} · ${v.apuesta} @${v.cuotaBet365} (justa ${v.cuotaJusta}, +${v.ventaja} %)`);
    for (const s of seguras) console.log(`SEGURA · ${s.partido} · ${s.mercado} · ${s.acierto} % (fallos ${s.fallosHistoricos}) · gana si la cuota es > ${s.cuotaMinima}`);
    fs.writeFileSync(process.argv[3] || 'picks.json', JSON.stringify(res, null, 1));
    for (const p of picks) console.log(`${new Date(p.inicio).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${p.liga} · ${p.partido} · gol 1ª parte ${(p.prob1T * 100).toFixed(0)} % · ~@${p.cuota1TAprox} · 1.50 hacia min ${p.minutoCuota150 ?? '—'} · 1.60 hacia min ${p.minutoCuota160 ?? '—'}${p.apta ? ' · APTA (75 %+)' : ''}`);
  });
}