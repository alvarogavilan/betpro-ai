#!/usr/bin/env node
// Resumen único de la mañana: TODAS las apuestas que hay que hacer hoy, en un solo mensaje y con los pasos exactos en Bet365.
// Lo usa .github/workflows/resumen-del-dia.yml después de correr nba-avisos.mjs y picks-gratis.mjs con BUZON=<fichero>.
// Uso: node src/resumen.mjs buzon.json estado-nba.json <inicioISO>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stakeValor, importeBase, eur, banca, enPausa } from './plan.mjs';
import { horaEspana, CUOTA_MINIMA } from './nba-avisos.mjs';
import { NOMBRE } from './picks-gratis.mjs';
import { texto as textoEsports } from './esports.mjs';
import { enviarTelegram, trocear, credenciales } from './envio.mjs';
import * as E from './envio.mjs';
import { anotar, deNba, deEmpate, deEsports, deTenis, sincronizar, leer, esReal, rachaMala, textoRacha } from './registro.mjs';
import { ciclo as liquidar } from './liquidador.mjs';
import { juicio } from './arbitro.mjs';
import { cargarSalud, textoSalud } from './vigilante.mjs';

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
  return `${ICON[i] || `${i + 1}.`} 🏀 <b>NBA</b> · ${horaEspana(p.start_time_utc)}\n<b>${partido}</b>\n` +
    `👉 <b>${elige}</b> · cuota ≥ <b>${c2(CUOTA_MINIMA)}</b> · <b>${eur(stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b))}</b>\n` +
    `<i>Bet365 → Baloncesto → NBA → partido → ${mercado} (${vale})</i>` + analisis(p);
}
/** Análisis detallado del pick (líneas ya escapadas en ficha.mjs). */
export const analisis = (p) => ((p.analisis || []).length ? `\n<i>Análisis</i>\n🔎 ${p.analisis.join('\n🔎 ')}` : '');
/** Bloque de un empate (pick de picks-gratis). */
export function bloqueEmpate(p, i, b = banca()) {
  if (p.lado === 'H' || p.lado === 'A') return `${ICON[i] || `${i + 1}.`} 💶 <b>Valor</b> · ${ukAEspana(p.fecha, p.hora)} · ${esc(NOMBRE[p.liga] || p.liga)}\n<b>${esc(p.local)} – ${esc(p.visitante)}</b>\n` +
    `👉 <b>Gana ${esc(p.equipo)} (${p.lado === 'H' ? '1' : '2'})</b> · cuota ≥ <b>${c2(p.cuotaMinima)}</b> (ahora ${c2(p.cuota)}) · <b>${eur(stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b))}</b>\n` +
    `<i>Bet365 → lupa → «${esc(p.local)}» → Resultado final → ${p.lado === 'H' ? '1' : '2'}</i>` + analisis(p);
  return `${ICON[i] || `${i + 1}.`} ⚽ <b>Empate</b> · ${ukAEspana(p.fecha, p.hora)} · ${esc(NOMBRE[p.liga] || p.liga)}\n<b>${esc(p.local)} – ${esc(p.visitante)}</b>\n` +
    `👉 <b>Empate (X)</b> · cuota ≥ <b>${c2(p.cuotaMinima)}</b> (ahora ${c2(p.cuota)}) · <b>${eur(stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b))}</b>\n` +
    `<i>Bet365 → lupa → «${esc(p.local)}» → Resultado final → X</i>` + analisis(p);
}

/** Bloque de un pick de tenis ATP (py/tenis_vivo.py, gran cálculo). */
export function bloqueTenis(p, i, b = banca()) {
  const h = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(p.inicio));
  return `${ICON[i] || `${i + 1}.`} 🎾 <b>Tenis ATP</b> · ${h} · ${esc(p.torneo)}\n<b>${esc(p.jugador)} – ${esc(p.rival)}</b>\n` +
    `👉 <b>Gana ${esc(p.jugador)}</b> · cuota ≥ <b>${c2(p.cuotaMinima)}</b> · <b>${eur(stakeValor('TENIS_ATP', p.valor, p.cuotaMinima, b))}</b>\n` +
    `<i>Bet365 → Tenis → ${esc(p.torneo)} → partido → Ganador del partido</i>` +
    `\n<i>Análisis</i>\n🔎 El modelo le da ${(100 * p.p).toFixed(1).replace('.', ',')} % frente al ${(100 * p.pPinnacle).toFixed(1).replace('.', ',')} % de ${p.ref === 'Polymarket' ? 'Polymarket' : 'Pinnacle'} (cuota justa ${c2(p.cuotaPinnacle)}).` +
    `\n🔎 ${p.rank ? `Ranking ${Math.round(p.rank)} contra ${p.rankRival ? Math.round(p.rankRival) : '¿?'}` : 'Sin ranking'} · ${p.partidos} partidos en el circuito · Elo ${p.elo >= 0 ? '+' : ''}${p.elo} · ${esc(p.superficie === 'Clay' ? 'tierra' : p.superficie === 'Grass' ? 'hierba' : 'pista dura')}.` +
    `\n🔎 Probado a ciegas 2024-26: +25 % en 204 apuestas, 3 de 3 temporadas en verde${p.ref === 'Polymarket' ? '. Precio de referencia: Polymarket (gratis); solo vale si Bet365 paga la cuota mínima o más' : ''}. Si el partido no se termina, Bet365 la anula.`;
}

/** Bloque de un pick de esports (esports.mjs). */
export function bloqueEsports(p, i, b = banca()) { return `${ICON[i] || `${i + 1}.`} ${textoEsports(p, b)}` + analisis(p); }

/** Selección del comité: de todo lo que tiene ventaja, solo las MAX mejores por euros esperados (ventaja × importe). */
export function elegirMejores(nba = [], empates = [], max = Number(process.env.MAX_APUESTAS || 99), b = banca(), esports = [], tenis = []) {
  // sin tope fijo: entra todo lo que tiene ventaja (el cálculo definitivo da más días y meses verdes así); se ordena por € esperados
  const c = [...nba.map((p) => ({ t: 'nba', p, e: (p.ev_prev || 0) * stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b) })),
    ...empates.map((p) => ({ t: 'empate', p, e: (p.valor || 0) * stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b) })),
    ...esports.map((p) => ({ t: 'esports', p, e: (p.valor || 0) * stakeValor('ESPORTS', p.valor, p.cuotaMinima, b) })),
    ...tenis.map((p) => ({ t: 'tenis', p, e: (p.valor || 0) * stakeValor('TENIS_ATP', p.valor, p.cuotaMinima, b) }))]
    // cálculo definitivo (política 10): fuera los picks cuyo importe según ventaja no llega a 1 € (ventaja demasiado pequeña)
    .filter((x) => (x.t === 'nba' ? importeBase('NBA2_K2', x.p.ev_prev, CUOTA_MINIMA) : x.t === 'esports' ? importeBase('ESPORTS', x.p.valor, x.p.cuotaMinima) : x.t === 'tenis' ? importeBase('TENIS_ATP', x.p.valor, x.p.cuotaMinima) : importeBase('GRATIS_EMPATE', x.p.valor, x.p.cuota)) >= 1)
    // árbitro final: valor corregido con todo el histórico; fuera lo que no aporta (valor < 0), ⭐ a lo mejor (≥ 6 %)
    .map((x) => { const [est, v, q] = x.t === 'nba' ? ['NBA2_K2', x.p.ev_prev, CUOTA_MINIMA] : x.t === 'esports' ? ['ESPORTS_ELO', x.p.valor, x.p.cuotaMinima]
      : x.t === 'tenis' ? ['TENIS_ATP', x.p.valor, x.p.cuotaMinima] : ['GRATIS_EMPATE', x.p.valor, x.p.cuota];
      const j = process.env.ARBITRO === '1' ? juicio(est, v, q) : null; if (j) { x.p.arbitro = j; x.p.estrella = j.estrella; } return x; })
    .filter((x) => process.env.ARBITRO !== '1' || !x.p.arbitro || x.p.arbitro.valor >= 0)
    .filter((x) => process.env.ARBITRO !== '1' || process.env.SOLO_ESTRELLAS !== '1' || x.p.estrella)
    .sort((x, y) => (y.p.estrella ? 1 : 0) - (x.p.estrella ? 1 : 0) || y.e - x.e);
  const top = c.slice(0, Math.max(0, max));
  return { nba: top.filter((x) => x.t === 'nba').map((x) => x.p), empates: top.filter((x) => x.t === 'empate').map((x) => x.p),
    esports: top.filter((x) => x.t === 'esports').map((x) => x.p), tenis: top.filter((x) => x.t === 'tenis').map((x) => x.p), descartadas: c.length - top.length };
}

/** Vigilante: los picks de un especialista en pausa no se apuestan; se apartan para apuntarlos en papel (siguen midiendo). */
const ESPECIALISTA = { nba: 'NBA2_K2', empates: 'GRATIS_EMPATE', esports: 'ESPORTS', tenis: 'TENIS_ATP' };
export function apartarPausados(sel) {
  const out = { ...sel }, papel = {};
  for (const [k, est] of Object.entries(ESPECIALISTA)) { const xs = sel[k] || []; papel[k] = enPausa(est) ? xs : []; out[k] = enPausa(est) ? [] : xs; }
  return { sel: out, papel, nPapel: Object.values(papel).reduce((s, x) => s + x.length, 0) };
}

/** Apuestas enviadas en días anteriores (viento NFL, empates…) que aún no han empezado y se juegan en las próximas 24 h. */
export const yaEnviadas = (libro, ahora = new Date(), horas = 24) => libro.filter((r) => esReal(r) && r.estado === 'pendiente' && Date.parse(r.inicio) > +ahora && Date.parse(r.inicio) <= +ahora + horas * 3600_000)
  .sort((a, b) => a.inicio.localeCompare(b.inicio));
const horaDe = (t) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

/** ¿Hay algo que contar por la mañana? Apuestas nuevas, apuestas ya enviadas que se juegan hoy o un fallo. */
export const hayQueMandar = ({ sel = {}, previas = [], fallos = [] }) => ['nba', 'empates', 'esports', 'tenis'].some((k) => (sel[k] || []).length) || previas.length > 0 || fallos.length > 0;

/** Mensaje de la mañana: SOLO apuestas con dinero (petición del 23/12/2026); las pruebas en papel se ven en la app. */
export function textoResumen({ fecha, nba = [], empates = [], esports = [], tenis = [], parte = null, avisosNba = [], sinClaveNba = false, descartadas = 0, previas = [], b = banca() }) {
  const total = nba.reduce((s, p) => s + stakeValor('NBA2_K2', p.ev_prev, CUOTA_MINIMA, b), 0) + empates.reduce((s, p) => s + stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b), 0) +
    esports.reduce((s, p) => s + stakeValor('ESPORTS', p.valor, p.cuotaMinima, b), 0) + tenis.reduce((s, p) => s + stakeValor('TENIS_ATP', p.valor, p.cuotaMinima, b), 0);
  const n = nba.length + empates.length + esports.length + tenis.length;
  const l = [`📋 <b>HOY</b> · ${fecha}${n ? ` — <b>${n} ${n > 1 ? 'apuestas' : 'apuesta'}</b> (${eur(total)} en total)` : ''}`, ''];
  if (n) {
    l.push(`Hazlas <b>por la mañana</b>: el precio empeora con las horas. Horas de España.`, '');
    let i = 0; const est = [...nba, ...empates, ...esports, ...tenis].filter((p) => p.estrella).length;
    if (est) l.push(`⭐ = <b>selección del árbitro</b> (${est}): las de más valor real, con importe ×1,5; ⭐⭐ = las mejores, ×4 (ya incluido en el importe).`, '');
    const m = (t, p) => (p.estrella ? `${p.arbitro && p.arbitro.nivel === 2 ? '⭐⭐' : '⭐'} ${t}` : t);
    for (const p of nba) l.push(m(bloqueNba(p, i++, b), p), '');
    for (const p of empates) l.push(m(bloqueEmpate(p, i++, b), p), '');
    for (const p of esports) l.push(m(bloqueEsports(p, i++, b), p), '');
    for (const p of tenis) l.push(m(bloqueTenis(p, i++, b), p), '');
    if (descartadas) l.push(`(Había ${descartadas} más con algo de ventaja; se dejan por el tope del día.)`, '');
    if (sinClaveNba && nba.length) l.push('🏀 Línea NBA: la pública de ESPN (DraftKings, apertura y actual; fuente gratis sin clave). Comprueba en Bet365 que la línea y la cuota llegan al mínimo.', '');
    l.push('✔️ Si la cuota está por debajo del mínimo, <b>no apuestes</b>.');
  } else {
    l.push(previas.length ? 'Hoy <b>no hay apuestas nuevas</b> antes del partido.' : 'Hoy <b>no hay apuestas antes del partido</b>: ninguna tiene ventaja suficiente.');
  }
  if (previas.length) {
    l.push('', '📌 <b>Ya enviadas, se juegan hoy</b> (no las repitas):');
    for (const p of previas) l.push(`• ${horaDe(p.inicio)} · <b>${esc(p.partido)}</b>\n   ${esc(p.seleccion)} · ${eur(p.importe)}`);
    l.push('');
  }
  if (!enPausa('P1T_2GOLES')) l.push('⏱️ Los avisos en directo llegan aparte, solo si se da la jugada.');
  for (const t of avisosNba) l.push('', esc(t));
  if (parte) {
    const { bal = {}, aprendizaje: a, enJuego = 0 } = parte;
    if (enJuego) l.push('', `⚽ Empates ya apostados que siguen en juego: ${enJuego}.`);
    if ((bal.ayer || []).length) {
      l.push('', '📊 <b>Liquidados</b>');
      for (const x of bal.ayer) l.push(`${x.gano ? '✅' : '❌'} ${esc(x.local)} ${x.goles} ${esc(x.visitante)} · ${x.pnl >= 0 ? '+' : ''}${eur(x.pnl)}`);
    }
    if (bal.n) l.push(`Acumulado empates: ${bal.ganadas}/${bal.n} · ${bal.eur >= 0 ? '+' : ''}${eur(Math.round(bal.eur * 100) / 100)}`);
    if (a && a.n && a.pausa) l.push('⏸️ Empates <b>en pausa</b>: hoy no se apuestan.');
  }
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
  const avisosNba = enPausa('NBA2_K2') ? [] : buzon.filter((x) => x.tipo === 'nba-texto' && !x.texto.startsWith('🏀 NBA ·')).map((x) => x.texto);
  const fecha = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date());
  const esp = buzon.filter((x) => x.tipo === 'esports').sort((a, b) => a.inicio.localeCompare(b.inicio));
  const ten = buzon.filter((x) => x.tipo === 'tenis').sort((a, b) => a.inicio.localeCompare(b.inicio));
  // vigilante de la cartera: salud de cada especialista con el libro real → importes ×½ o pausa (antes de calcular importes)
  const salud = cargarSalud(process.env.REGISTRO);
  const { sel, papel } = apartarPausados(elegirMejores(nba, empates, undefined, undefined, esp, ten));
  let previas = []; try { if (process.env.REGISTRO) previas = yaEnviadas(leer(process.env.REGISTRO, 10)); } catch (e) { console.log(`ya enviadas: ${e.message}`); }
  const texto = textoResumen({ fecha, previas, nba: sel.nba, empates: sel.empates, esports: sel.esports, tenis: sel.tenis, descartadas: sel.descartadas, parte, avisosNba, sinClaveNba: process.env.SIN_CLAVE_NBA === '1' });
  console.log(texto.replace(/<[^>]+>/g, ''));
  const fallos = String(process.env.FALLOS || '').split(',').map((x) => x.trim()).filter(Boolean);
  let racha = ''; try { if (process.env.REGISTRO) racha = textoRacha(rachaMala(leer(process.env.REGISTRO))); } catch {}
  let vig = ''; try { vig = textoSalud(salud); } catch {}
  const final0 = [texto, racha, vig].filter(Boolean).join('\n\n');
  const final = fallos.length ? `${final0}\n\n⚠️ Hoy no se pudo revisar: ${fallos.join(', ')}. Lo estoy mirando; el resto de apuestas es válido.` : final0;
  try { console.log(textoSalud(salud, true).replace(/<[^>]+>/g, '')); } catch {}   // la salud de las pruebas solo va al registro del job
  if (process.env.SIN_TELEGRAM === '1') return;   // prueba en seco: ni Telegram ni libro
  if (!credenciales().ok) { console.log('Falta Telegram: no se envía'); process.exitCode = 1; return; }
  // el mensaje de la mañana es el más importante: si Telegram falla, se reintenta cada minuto durante 10 minutos
  // sin nada que apostar no se manda nada (petición del 25/12/2026), salvo que algo haya fallado
  const hayMensaje = hayQueMandar({ sel, previas, fallos });
  if (!hayMensaje) console.log('Hoy no hay nada que apostar: no se envía mensaje');
  const trozos = hayMensaje ? trocear(final) : [], hechos = new Set(); let msg0 = null;
  for (let intento = 0; intento < 10 && hechos.size < trozos.length; intento++) {
    if (intento) { console.log(`Telegram no respondió; reintento ${intento} en 60 s`); await new Promise((r) => setTimeout(r, 60000)); }
    for (let i = 0; i < trozos.length; i++) if (!hechos.has(i) && (await E.enviarTelegram(trozos[i]))) { hechos.add(i); if (i === 0) msg0 = E.ultimoId; }
  }
  const ok = hechos.size === trozos.length; if (!ok) process.exitCode = 1;
  // libro de picks: lo enviado se apunta para avisar del resultado al terminar cada evento y para el resumen de la noche
  const REG = process.env.REGISTRO;
  if (REG && ok) {
    const enPapelR = (r) => ({ ...r, papel: true, importe: 0 });
    const conMsg = (r) => (msg0 ? { ...r, msg: msg0 } : r);   // el resultado llegará como respuesta al resumen de la mañana
    const n = anotar(REG, [...[...sel.nba.map((p) => deNba(p)), ...sel.empates.map((p) => deEmpate(p)), ...sel.esports.map((p) => deEsports(p)), ...sel.tenis.map((p) => deTenis(p))].map(conMsg),
      ...papel.nba.map((p) => enPapelR(deNba(p))), ...papel.empates.map((p) => enPapelR(deEmpate(p))), ...papel.esports.map((p) => enPapelR(deEsports(p))), ...papel.tenis.map((p) => enPapelR(deTenis(p)))]);
    console.log(`registro: ${n} picks apuntados`); sincronizar(REG, `Picks de la mañana ${new Date().toISOString().slice(0, 10)}`);
  }
  if (REG) { try { const r = await liquidar(REG); console.log(`liquidador: ${r.liquidados} resultados`); } catch (e) { console.log(`liquidador: ${e.message}`); } }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
