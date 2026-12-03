#!/usr/bin/env node
// Resumen único de la mañana: TODAS las apuestas que hay que hacer hoy, en un solo mensaje y con los pasos exactos en Bet365.
// Lo usa .github/workflows/resumen-del-dia.yml después de correr nba-avisos.mjs y picks-gratis.mjs con BUZON=<fichero>.
// Uso: node src/resumen.mjs buzon.json estado-nba.json <inicioISO>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stakeEur, stakeValor, importeBase, stakeDirecto, bancaMinima, eur, banca, DIRECTO_1T } from './plan.mjs';
import { horaEspana, CUOTA_MINIMA } from './nba-avisos.mjs';
import { NOMBRE } from './picks-gratis.mjs';
import { texto as textoEsports } from './esports.mjs';
import { enviarTelegram, trocear, credenciales } from './envio.mjs';
import { anotar, deNba, deEmpate, deEsports, sincronizar } from './registro.mjs';
import { ciclo as liquidar } from './liquidador.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const c2 = (x) => Number(x).toFixed(2).replace('.', ',');
const num = (x) => String(x).replace('.', ',');
const signo = (x) => (x === 0 ? '0' : x > 0 ? `+${num(x)}` : num(x));
const ICON = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

/** Hora UK (football-data) → hora España (siempre +1 h; ambos países cambian de hora el mismo día). */
export function ukAEspana(fecha, hora) {
  const [d, m, y] = String(fecha).includes('/') ? fecha.split('/') : String(fecha).split('-').reverse();
  const [h, mi] = String(hora || '00:00').split(':').map(Number);
  const t = new Date(Date.UTC(Number(y.length === 2 ? '20' + y : y), Number(m) - 1, Number(d), h + 1, mi));
  const dias = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  return `${dias[t.getUTCDay()]} ${String(t.getUTCDate()).padStart(2, '0')}/${String(t.getUTCMonth() + 1).padStart(2, '0')} ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
}

/** Bloque de una apuesta NBA (pick guardado por nba-avisos en estado.picks). */
export function bloqueNba(p, i, b = banca()) {
  const partido = `${esc(p.home_team)} – ${esc(p.away_team)}`;
  let mercado, elige, vale;
  if (p.mercado === 'total') {
    const mas = p.lado === 'OVER';
    mercado = 'Total de puntos'; elige = `${mas ? 'Más' : 'Menos'} de ${num(p.linea)}`;
    vale = mas ? `${num(p.linea - 0.5)} o menos también vale` : `${num(p.linea + 0.5)} o más también vale`;
  } else {
    const local = p.lado === 'LOCAL', eq = local ? p.home_team : p.away_team, lin = local ? p.linea : -p.linea;
    mercado = 'Hándicap'; elige = `${esc(eq)} ${signo(lin)}`; vale = `${signo(lin + 0.5)} o más también vale`;
  }
  return `${ICON[i] || `${i + 1}.`} 🏀 <b>NBA</b> · ${horaEspana(p.start_time_utc)} (España)\n<b>${partido}</b>\n` +
    `Bet365 → Baloncesto → NBA → partido → <b>${mercado}</b>\nElige: <b>${elige}</b> (${vale})\n` +
    `Cuota mínima <b>${c2(CUOTA_MINIMA)}</b> · Importe <b>${eur(stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b))}</b>` + analisis(p);
}
/** Análisis detallado del pick (líneas ya escapadas en ficha.mjs). */
export const analisis = (p) => ((p.analisis || []).length ? `\n<i>Análisis</i>\n🔎 ${p.analisis.join('\n🔎 ')}` : '');
/** Bloque de un empate (pick de picks-gratis). */
export function bloqueEmpate(p, i, b = banca()) {
  return `${ICON[i] || `${i + 1}.`} ⚽ <b>Empate</b> · ${ukAEspana(p.fecha, p.hora)} (España) · ${esc(NOMBRE[p.liga] || p.liga)}\n<b>${esc(p.local)} – ${esc(p.visitante)}</b>\n` +
    `Bet365 → lupa → «${esc(p.local)}» → <b>Resultado final</b> → <b>X</b>\n` +
    `Cuota mínima <b>${c2(p.cuotaMinima)}</b> (ahora ${c2(p.cuota)}) · Importe <b>${eur(stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b))}</b>` + analisis(p);
}

/** Bloque de un pick de esports (esports.mjs). */
export function bloqueEsports(p, i, b = banca()) { return `${ICON[i] || `${i + 1}.`} ${textoEsports(p, b)}` + analisis(p); }

/** Selección del comité: de todo lo que tiene ventaja, solo las MAX mejores por euros esperados (ventaja × importe). */
export function elegirMejores(nba = [], empates = [], max = Number(process.env.MAX_APUESTAS || 99), b = banca(), esports = []) {
  // sin tope fijo: entra todo lo que tiene ventaja (el cálculo definitivo da más días y meses verdes así); se ordena por € esperados
  const c = [...nba.map((p) => ({ t: 'nba', p, e: (p.ev_prev || 0) * stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b) })),
    ...empates.map((p) => ({ t: 'empate', p, e: (p.valor || 0) * stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b) })),
    ...esports.map((p) => ({ t: 'esports', p, e: (p.valor || 0) * stakeValor('ESPORTS', p.valor, p.cuotaMinima, b) }))]
    // cálculo definitivo (política 10): fuera los picks cuyo importe según ventaja no llega a 1 € (ventaja demasiado pequeña)
    .filter((x) => (x.t === 'nba' ? importeBase('NBA2_K2', x.p.ev_prev, CUOTA_MINIMA) : x.t === 'esports' ? importeBase('ESPORTS', x.p.valor, x.p.cuotaMinima) : importeBase('GRATIS_EMPATE', x.p.valor, x.p.cuota)) >= 1)
    .sort((x, y) => y.e - x.e);
  const top = c.slice(0, Math.max(0, max));
  return { nba: top.filter((x) => x.t === 'nba').map((x) => x.p), empates: top.filter((x) => x.t === 'empate').map((x) => x.p),
    esports: top.filter((x) => x.t === 'esports').map((x) => x.p), descartadas: c.length - top.length };
}

export function textoResumen({ fecha, nba = [], empates = [], esports = [], esportsParte = null, parte = null, avisosNba = [], sinClaveNba = false, descartadas = 0, b = banca() }) {
  const total = nba.reduce((s, p) => s + stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b), 0) + empates.reduce((s, p) => s + stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b), 0) +
    esports.reduce((s, p) => s + stakeValor('ESPORTS', p.valor, p.cuotaMinima, b), 0);
  const l = [`📋 <b>APUESTAS DE HOY</b> · ${fecha} · banca ${eur(b)}`, ''];
  const n = nba.length + empates.length + esports.length;
  if (n) {
    l.push(`${n > 1 ? `Haz estas <b>${n}</b> apuestas` : 'Haz esta <b>apuesta</b>'} <b>ahora, por la mañana</b> (total ${eur(total)}). ${n > 1 ? 'Son todas' : 'Es'} <b>antes del partido</b>: el precio empeora con las horas.`, '');
    let i = 0;
    for (const p of nba) l.push(bloqueNba(p, i++, b), '');
    for (const p of empates) l.push(bloqueEmpate(p, i++, b), '');
    for (const p of esports) l.push(bloqueEsports(p, i++, b), '');
    if (descartadas) l.push(`(Había ${descartadas} más con algo de ventaja; se dejan por el tope del día.)`, '');
    l.push('✔️ Antes de pulsar «Apostar»: cuota ≥ mínima · importe exacto · mercado correcto. Si la cuota está por debajo, <b>sáltala</b>.');
  } else {
    l.push('Hoy <b>no hay apuestas antes del partido</b> con ventaja. No apuestes nada salvo el directo de abajo si se da.');
  }
  if (sinClaveNba) l.push('', '🏀 NBA con líneas públicas de ESPN (gratis): la cuota exacta compruébala en Bet365.');
  for (const t of avisosNba) l.push('', esc(t));
  l.push('', `⏱️ <b>Directo 1ª parte</b> (${eur(stakeDirecto(b))}): de 11:50 a 05:20 te llega un aviso cuando un partido va con <b>2 goles</b> antes del descanso → «1ª parte Más de 2,5» si Bet365 paga al menos:`);
  l.push(DIRECTO_1T.map((r) => `min ${r.minuto}: ${c2(r.normal)}`).join(' · ') + '. Cada aviso trae la cuota ajustada a su liga (más baja en las goleadoras, más alta en las cerradas).');
  if (parte) {
    const { bal = {}, aprendizaje: a, enJuego = 0 } = parte;
    if (enJuego) l.push('', `⚽ Empates ya apostados que siguen en juego: ${enJuego}.`);
    if ((bal.ayer || []).length) {
      l.push('', '📊 <b>Liquidados</b>');
      for (const x of bal.ayer) l.push(`${x.gano ? '✅' : '❌'} ${esc(x.local)} ${x.goles} ${esc(x.visitante)} · ${x.pnl >= 0 ? '+' : ''}${eur(x.pnl)}`);
    }
    if (bal.n) l.push(`Acumulado empates: ${bal.ganadas}/${bal.n} · ${bal.eur >= 0 ? '+' : ''}${eur(Math.round(bal.eur * 100) / 100)}`);
    if (a && a.n) l.push(`🧠 Aprendizaje (${a.n} empates vs cierre): ${(100 * a.media).toFixed(1).replace('.', ',')} % → ${a.pausa ? '<b>EN PAUSA</b> (sigue en papel)' : 'activo'}` +
      (a.ligasFuera.length ? ` · ligas apartadas: ${a.ligasFuera.map((x) => esc(NOMBRE[x] || x)).join(', ')}` : ''));
  }
  if (esportsParte) {
    const { liq = [], bal } = esportsParte;
    if (liq.length) { l.push('', '🎮 <b>Esports liquidados</b>'); for (const x of liq) l.push(`${x.estado === 'ganado' ? '✅' : '❌'} ${esc(x.equipo)} (${esc(x.local)} – ${esc(x.visitante)})`); }
    if (bal && bal.n) l.push(`Acumulado esports: ${bal.ganadas}/${bal.n} acertados.`);
  }
  l.push('', `Tope del día: ${eur(Math.round(b * 0.1))}. No subas importes para recuperar.`);
  const bm = bancaMinima(); if (bm && b < bm) l.push(`⚠️ Con apuestas de este tamaño hace falta una banca de al menos ${eur(bm)} (ahora ${eur(b)}): el riesgo de quedarte sin dinero es alto.`);
  return l.join('\n');
}

async function main() {
  const [buzonF, nbaF, inicio = new Date(Date.now() - 3600_000).toISOString()] = process.argv.slice(2);
  let buzon = []; try { buzon = JSON.parse(fs.readFileSync(buzonF, 'utf8')); } catch {}
  let estNba = {}; try { estNba = JSON.parse(fs.readFileSync(nbaF, 'utf8')); } catch {}
  const nba = (estNba.picks || []).filter((p) => p.enviado >= inicio).sort((a, b) => a.start_time_utc.localeCompare(b.start_time_utc));
  const empates = buzon.filter((x) => x.tipo === 'empate').sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const parte = buzon.find((x) => x.tipo === 'parte') || null;
  // del NBA solo se añaden los avisos que no son picks (balance de anoche, créditos…); los picks ya van en bloques
  const avisosNba = buzon.filter((x) => x.tipo === 'nba-texto' && !x.texto.startsWith('🏀 NBA ·')).map((x) => x.texto);
  const fecha = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date());
  const esp = buzon.filter((x) => x.tipo === 'esports').sort((a, b) => a.inicio.localeCompare(b.inicio));
  const esportsParte = { liq: buzon.filter((x) => x.tipo === 'esports-liq').flatMap((x) => x.liq), bal: buzon.find((x) => x.tipo === 'esports-bal') || null };
  const sel = elegirMejores(nba, empates, undefined, undefined, esp);
  const texto = textoResumen({ fecha, nba: sel.nba, empates: sel.empates, esports: sel.esports, esportsParte, descartadas: sel.descartadas, parte, avisosNba, sinClaveNba: process.env.SIN_CLAVE_NBA === '1' });
  console.log(texto.replace(/<[^>]+>/g, ''));
  const fallos = String(process.env.FALLOS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const final = fallos.length ? `${texto}\n\n⚠️ Hoy no se pudo revisar: ${fallos.join(', ')}. Lo estoy mirando; el resto de apuestas es válido.` : texto;
  if (!credenciales().ok) { console.log('Falta Telegram: no se envía'); process.exitCode = 1; return; }
  // el mensaje de la mañana es el más importante: si Telegram falla, se reintenta cada minuto durante 10 minutos
  const trozos = trocear(final), hechos = new Set();
  for (let intento = 0; intento < 10 && hechos.size < trozos.length; intento++) {
    if (intento) { console.log(`Telegram no respondió; reintento ${intento} en 60 s`); await new Promise((r) => setTimeout(r, 60000)); }
    for (let i = 0; i < trozos.length; i++) if (!hechos.has(i) && (await enviarTelegram(trozos[i]))) hechos.add(i);
  }
  const ok = hechos.size === trozos.length; if (!ok) process.exitCode = 1;
  // libro de picks: lo enviado se apunta para avisar del resultado al terminar cada evento y para el resumen de la noche
  const REG = process.env.REGISTRO;
  if (REG && ok) {
    const n = anotar(REG, [...sel.nba.map((p) => deNba(p)), ...sel.empates.map((p) => deEmpate(p)), ...sel.esports.map((p) => deEsports(p))]);
    console.log(`registro: ${n} picks apuntados`); sincronizar(REG, `Picks de la mañana ${new Date().toISOString().slice(0, 10)}`);
  }
  if (REG) { try { const r = await liquidar(REG); console.log(`liquidador: ${r.liquidados} resultados`); } catch (e) { console.log(`liquidador: ${e.message}`); } }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
