// Picks GRATIS sin ninguna API: empate en Bet365 a cuota de apertura cuando el modelo del comité prevé que el precio
// justo de cierre lo hará valer (valor = cuota B365 × p(cierre previsto) − 1 ≥ 0). Fuente: ficheros públicos de
// football-data.co.uk (fixtures.csv con las cuotas de los próximos partidos + CSV de temporadas para Elo y forma).
// Prueba a ciegas 2024-26: 425 apuestas, +12,6 % (no significativo), CLV +2,5 % (z 7,8). Se manda en modo PRUEBA.
// Uso: TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… node src/picks-gratis.mjs <dir_historial_csv> [estado.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, construirEstado, seleccionarPicks } from './gratis/modelo-empates.mjs';
import { stakeEur, stakeValor, eur, banca, textoParte, enPausa } from './plan.mjs';
import { cargarSalud } from './vigilante.mjs';
import { fichaEmpate, partidosFd } from './ficha.mjs';
import * as E from './envio.mjs';
const enviarTelegram = (...a) => E.enviarTelegram(...a);
import { anotar, deEmpate, sincronizar, siguienteNumero } from './registro.mjs';
import { seleccionarValor, eventosPinnacle, ligasConPartidos, eventosSmarkets } from './valor-pinnacle.mjs';

export const NOMBRE = { E0: 'Premier', E1: 'Championship', E2: 'League One', E3: 'League Two', EC: 'National League', SC0: 'Escocia 1', SC1: 'Escocia 2',
  SC2: 'Escocia 3', SC3: 'Escocia 4', D1: 'Bundesliga', D2: '2. Bundesliga', I1: 'Serie A', I2: 'Serie B', SP1: 'LaLiga', SP2: 'LaLiga 2', F1: 'Ligue 1',
  F2: 'Ligue 2', N1: 'Eredivisie', B1: 'Bélgica', P1: 'Portugal', T1: 'Turquía', G1: 'Grecia' };

/** Referencia del pick de valor: «Pinnacle» (con clave) o «Smarkets» (sin clave, solo en papel). */
export const refValor = (p) => p.ref || 'Pinnacle';
export const cuotaRefValor = (p) => p.cuotaRef ?? p.cuotaPinnacle;
export function mensajePick(p) {
  if ((p.lado === 'H' || p.lado === 'A') && refValor(p) !== 'Pinnacle') return `📝 <b>VALOR vs ${refValor(p)}</b> · <i>solo en papel, no se apuesta</i>\n${NOMBRE[p.liga] || p.liga} · ${p.fecha} ${p.hora} (hora UK)\n<b>${p.local} – ${p.visitante}</b>\n` +
    `Gana <b>${p.equipo}</b> (${p.lado === 'H' ? '1' : '2'}) · Bet365 <b>${p.cuota.toFixed(2)}</b> · valor ${(100 * p.valor).toFixed(1)} % frente al precio medio de ${refValor(p)} (${cuotaRefValor(p).toFixed(2)}).\n` +
    `Referencia sin validar: se apunta en papel para medirla.`;
  if (p.lado === 'H' || p.lado === 'A') return `💶 <b>VALOR</b> · <i>especialista nuevo</i>\n${NOMBRE[p.liga] || p.liga} · ${p.fecha} ${p.hora} (hora UK)\n<b>${p.local} – ${p.visitante}</b>\n` +
    `Gana <b>${p.equipo}</b> (${p.lado === 'H' ? '1' : '2'}) · Bet365 <b>${p.cuota.toFixed(2)}</b> · entra si sigue ≥ <b>${p.cuotaMinima.toFixed(2)}</b> · valor ${(100 * p.valor).toFixed(1)} %\n` +
    `Pinnacle, sin margen, lo pone a ${cuotaRefValor(p).toFixed(2)}: Bet365 paga de más.\nApuesta: <b>${eur(stakeValor('GRATIS_EMPATE', p.valor, p.cuota))}</b>.`;
  return `🎯 <b>EMPATE (picks gratis)</b> · <i>prueba</i>\n${NOMBRE[p.liga] || p.liga} · ${p.fecha} ${p.hora} (hora UK)\n<b>${p.local} – ${p.visitante}</b>\n` +
    `Bet365 empate <b>${p.cuota.toFixed(2)}</b> · entra si sigue ≥ <b>${p.cuotaMinima.toFixed(2)}</b> · valor ${(100 * p.valor).toFixed(1)} %\n` +
    `El modelo prevé que el empate bajará antes del partido: apuesta cuanto antes.\n` +
    `Apuesta: <b>${eur(stakeValor('GRATIS_EMPATE', p.valor, p.cuota))}</b>.` +
    ((p.analisis || []).length ? `\n🔎 ${p.analisis.join('\n🔎 ')}` : '');
}
/** Liquida picks pasados con los resultados de football-data (Date dd/mm/aaaa, HomeTeam, FTHG, FTAG). */
export function liquidarPicks(activos, hist, hoyIso, stake = stakeEur('GRATIS_EMPATE')) {
  const idx = new Map();
  for (const r of hist) {
    const [d, m, y] = String(r.Date || '').split('/'); if (!y) continue;
    const iso = `${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    idx.set(`${iso}|${r.HomeTeam}|${r.AwayTeam}`, r);
  }
  const quedan = [], cerrados = [];
  for (const p of activos) {
    const r = idx.get(`${p.fecha}|${p.local}|${p.visitante}`);
    if (r && r.FTHG !== '' && r.FTAG !== '' && r.FTHG != null) {
      const gl = Number(r.FTHG), gv = Number(r.FTAG), gano = p.lado === 'H' ? gl > gv : p.lado === 'A' ? gv > gl : gl === gv;
      cerrados.push({ ...p, gano, goles: `${r.FTHG}-${r.FTAG}`, pnl: p.papel ? 0 : (gano ? Math.round(stake * (p.cuota - 1) * 100) / 100 : -stake), clv: clvCierre(p.cuota, r, p.lado || 'D') });
    } else if (p.fecha >= addDias(hoyIso, -10)) quedan.push(p);
  }
  return { quedan, cerrados };
}
/** Valor frente al precio justo de cierre (Pinnacle, si no Betfair, si no la media): cuota × p_justa(empate) − 1. */
export function clvCierre(cuota, r, lado = 'D') {
  for (const [h, d, a] of [['PSCH', 'PSCD', 'PSCA'], ['BFECH', 'BFECD', 'BFECA'], ['AvgCH', 'AvgCD', 'AvgCA']]) {
    const H = Number(r[h]), Dd = Number(r[d]), A = Number(r[a]);
    if (H > 1 && Dd > 1 && A > 1) { const q = 1 / H + 1 / Dd + 1 / A, x = lado === 'H' ? H : lado === 'A' ? A : Dd; return Math.round((cuota * (1 / x) / q - 1) * 10000) / 10000; }
  }
  return null;
}
/** Aprende de los fallos: pausa el método si deja de ganar a la cuota de cierre y saca las ligas donde pierde. */
export function aprender(historial) {
  const con = historial.filter((x) => x.clv != null && !x.lado);   // el aprendizaje es de los empates
  const ult = con.slice(-60), n = ult.length;
  const media = n ? ult.reduce((a, x) => a + x.clv, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(ult.reduce((a, x) => a + (x.clv - media) ** 2, 0) / (n - 1)) : 0;
  const se = n ? sd / Math.sqrt(n) : 0;
  const pausa = n >= 30 && media + se < 0;                       // claramente por debajo del cierre
  const porLiga = {};
  for (const x of con) (porLiga[x.liga] ||= []).push(x.clv);
  const ligasFuera = Object.entries(porLiga).filter(([, v]) => v.length >= 12 && v.reduce((a, b) => a + b, 0) / v.length < -0.01).map(([k]) => k).sort();
  return { n, media: Math.round(media * 10000) / 10000, pausa, ligasFuera };
}
export function addDias(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
export function hoyMadrid(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) % 24 };
}
export const clave = (p) => `${p.fecha}|${p.local}|${p.visitante}${p.lado ? '|' + p.lado : ''}`;
export function nuevos(picks, enviados) { return picks.filter((p) => !enviados[clave(p)]); }

async function main() {
  const DIR = path.dirname(fileURLToPath(import.meta.url));
  const hdir = process.argv[2], file = process.argv[3] || 'estado-gratis.json';
  const tok = ((process.env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0];
  const chat = ((process.env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0];
  let st = {}; try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  st.enviados ||= {};
  const modelo = JSON.parse(fs.readFileSync(path.join(DIR, 'gratis/modelo_gratis.json'), 'utf8'));
  const r = await fetch('https://www.football-data.co.uk/fixtures.csv');
  if (!r.ok) throw new Error(`fixtures.csv: HTTP ${r.status}`);
  const fixtures = parseCsv(await r.text());
  let hist = [];
  for (const f of fs.readdirSync(hdir).filter((x) => x.endsWith('.csv')).sort()) hist = hist.concat(parseCsv(fs.readFileSync(path.join(hdir, f), 'latin1')));
  const { E } = construirEstado(hist, { elo: modelo.elo, ew: modelo.ew });
  const picks = seleccionarPicks(fixtures, E, modelo, {});
  // especialista «valor» (local/visitante): con clave de The Odds API, contra Pinnacle (validado); sin clave, contra el
  // exchange Smarkets (API pública): referencia sin validar → todos esos picks van SOLO EN PAPEL (p.papel = true)
  const key = ((process.env.THE_ODDS_API_KEY || '').replace(/\s+/g, '').match(/[A-Za-z0-9]{20,}/) || [''])[0];
  if (key) {
    try { const lig = ligasConPartidos(fixtures); const val = seleccionarValor(fixtures, await eventosPinnacle(lig, key)); console.log(`valor: ${lig.length} ligas consultadas · ${val.length} picks`); picks.push(...val); }
    catch (e) { console.log(`valor: ${e.message}`); }
  } else {
    try { const val = seleccionarValor(fixtures, await eventosSmarkets(fixtures), { ref: 'Smarkets' }); console.log(`valor (sin clave, contra Smarkets, SOLO EN PAPEL): ${val.length} picks`); picks.push(...val); }
    catch (e) { console.log(`valor (Smarkets): ${e.message}`); }
  }
  const nv = nuevos(picks, st.enviados);
  console.log(`fixtures ${fixtures.length} · historial ${hist.length} · picks ${picks.length} · nuevos ${nv.length}`);
  const seco = process.env.SIN_TELEGRAM === '1';   // prueba en seco: enseña lo que mandaría, sin Telegram ni libro
  const enviar = async (txt) => { console.log(txt.replace(/<[^>]+>/g, '')); return tok && chat && !seco ? enviarTelegram(txt) : false; };
  const anotarTarde = [];
  st.activos ||= []; st.balance ||= { n: 0, ganadas: 0, eur: 0 }; st.historial ||= [];
  const ap = aprender(st.historial);
  // BUZON: modo «resumen del día» → en vez de mandar cada mensaje, se apunta para un único resumen de la mañana
  const buzon = process.env.BUZON, apuntar = (x) => { let b = []; try { b = JSON.parse(fs.readFileSync(buzon, 'utf8')); } catch {} b.push(x); fs.writeFileSync(buzon, JSON.stringify(b)); };
  const P = partidosFd(hist);
  // vigilante de la cartera: si el especialista está en pausa por sus resultados reales, el pick se apunta solo en papel
  if (process.env.REGISTRO && !buzon) cargarSalud(process.env.REGISTRO);
  for (const p of nv) {
    if (p.lado && refValor(p) !== 'Pinnacle') p.analisis = [`Valor vs ${refValor(p)}: el precio medio del exchange (back/lay, sin margen) es ${cuotaRefValor(p).toFixed(2)}; Bet365 paga ${p.cuota.toFixed(2)}: +${(100 * p.valor).toFixed(1)} %.`, 'Referencia sin validar (contra Betfair Exchange la regla perdía): solo en papel.'];
    else if (p.lado) p.analisis = [`Pinnacle (la casa más afilada) lo pone a ${cuotaRefValor(p).toFixed(2)} sin margen; Bet365 paga ${p.cuota.toFixed(2)}: +${(100 * p.valor).toFixed(1)} %.`, 'Gran cálculo 2016-2026: 484 apuestas, +10 %, 7 de 11 temporadas en verde; cuota media alta (5,4): muchos días en rojo y pocos aciertos grandes.'];
    else try { p.analisis = fichaEmpate(p, P); } catch (e) { p.analisis = []; console.log(`ficha: ${e.message}`); }
    // si el método está en pausa o la liga está fuera, se sigue en papel (sin mandar) para poder volver cuando mejore
    // valor contra una referencia sin validar (Smarkets, sin clave): siempre en papel. Se queda en este estado (no en el
    // libro de picks) para no mezclarlo con los resultados reales del especialista que mira el vigilante
    const papel = !!p.papel || (!p.lado && (ap.pausa || ap.ligasFuera.includes(p.liga)));
    if (!papel && seco) { await enviar(mensajePick(p)); console.log(`(en seco: no se manda ni se apunta) ${p.local} – ${p.visitante}`); continue; }
    if (!papel && !buzon && process.env.REGISTRO && enPausa('GRATIS_EMPATE')) { console.log(`(papel, vigilante) ${p.local} – ${p.visitante}`); anotarTarde.push({ ...deEmpate(p), papel: true, importe: 0 }); }
    else if (!papel) {
      if (buzon) apuntar({ tipo: 'empate', ...p });
      // si Telegram no lo entregó, NO se da por enviado: la próxima ejecución lo vuelve a intentar
      else {
        const num = process.env.REGISTRO ? siguienteNumero(process.env.REGISTRO) + anotarTarde.filter((r) => !r.papel).length : null;
        if (await enviar((num ? `🔢 <b>Pick nº ${num} de hoy</b>\n` : '') + mensajePick(p))) { if (process.env.REGISTRO) anotarTarde.push({ ...deEmpate(p), ...(num ? { num } : {}), ...(E.ultimoId ? { msg: E.ultimoId } : {}) }); }
        else { console.log(`Telegram no entregó ${p.local} – ${p.visitante}: se reintentará`); process.exitCode = 1; continue; }
      }
    } else console.log(`(papel) ${p.lado && p.ref ? mensajePick(p).replace(/<[^>]+>/g, '') : `${p.local} – ${p.visitante}`}`);
    st.enviados[clave(p)] = Date.now();
    st.activos.push({ fecha: p.fecha, hora: p.hora, liga: p.liga, local: p.local, visitante: p.visitante, cuota: p.cuota, cuotaMinima: p.cuotaMinima, ...(p.lado ? { lado: p.lado } : {}), ...(p.ref ? { ref: p.ref, cuotaRef: p.cuotaRef } : {}), ...(papel ? { papel: true } : {}) });
  }
  if (anotarTarde.length) { console.log(`registro: ${anotar(process.env.REGISTRO, anotarTarde)} picks apuntados`); sincronizar(process.env.REGISTRO, 'Picks de la tarde'); }
  // liquidar los ya jugados y mandar el parte del día (una vez al día, desde las 9:00 de España)
  const { iso: hoy, hora } = hoyMadrid();
  const { quedan, cerrados } = liquidarPicks(st.activos, hist, hoy);
  st.activos = quedan;
  for (const c of cerrados) {
    st.historial.push({ fecha: c.fecha, liga: c.liga, cuota: c.cuota, gano: c.gano, clv: c.clv, papel: !!c.papel, ...(c.lado ? { lado: c.lado } : {}), ...(c.ref ? { ref: c.ref } : {}) });
    if (c.papel) continue;
    st.balance.n += 1; st.balance.ganadas += c.gano ? 1 : 0; st.balance.eur += c.pnl;
  }
  st.historial = st.historial.slice(-400);
  st.porLiquidar = [...(st.porLiquidar || []), ...cerrados.filter((c) => !c.papel)];
  const apr = aprender(st.historial);
  if ((hora >= 9 && st.parte !== hoy) || process.env.PARTE === '1') {
    const activosHoy = st.activos.filter((p) => p.fecha >= hoy && !p.papel);
    if (buzon) apuntar({ tipo: 'parte', enJuego: activosHoy.length, bal: { ayer: st.porLiquidar, ...st.balance }, aprendizaje: apr });
    else await enviar(textoParte({ fecha: hoy.split('-').reverse().join('/'), activos: activosHoy, bal: { ayer: st.porLiquidar, ...st.balance }, aprendizaje: apr }));
    st.parte = hoy; st.porLiquidar = [];
  }
  for (const [k, v] of Object.entries(st.enviados)) if (Date.now() - v > 20 * 86400_000) delete st.enviados[k];
  fs.writeFileSync(file, JSON.stringify(st));
}
if (process.argv[1] && process.argv[1].endsWith('picks-gratis.mjs')) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
