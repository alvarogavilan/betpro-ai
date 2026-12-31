#!/usr/bin/env node
// Fútbol americano universitario (FBS y FCS): gran favorito y total corto → MÁS puntos, ANTES del partido. Regla congelada el 31/12/2026:
//   (total − |hándicap|) / 2 ≤ 7. Las dos líneas juntas le dejan al débil 7 puntos o menos, y nadie puede anotar menos de 0: el total sale bajo.
//   scripts/comite/estudios_eeuu (E2; idea de Arscott, J. of Sports Economics 2023): a ciegas 2020-26 +17,8 % (n 213, z por día 2,91), con otra fuente
//   2007-21 +19,6 % a la apertura; rehecho aparte desde la base: 288 apuestas 2017-26, 67,9 %, +28,7 % (n 46 de ellas entre equipos FCS, 87 %).
//   Flojea: 2006-11 en negativo y 2025 a cero. Se para si con n ≥ 40 el rendimiento a la cuota mínima baja del −10 %.
import { fileURLToPath } from 'node:url';
import { anotar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { stakeValor, enPausa, eur, confianza, horquilla } from './plan.mjs';
import { minBetfair, cuando } from './nfl-viento.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';
import { cargarSalud } from './vigilante.mjs';

/** Aciertos: los de un partido con favorito de 21 o más (71, 61 y 54 %) + un TERCIO de la ventaja vista (82, 73 y 68 %). */
export const REGLA = { est: 'NCAAF_CERO', corte: 7, horas: [2, 20], escalera: [{ puntos: -7, cuotaMin: 1.40, acierto: 74 }, { puntos: -3, cuotaMin: 1.60, acierto: 65 }, { puntos: 0, cuotaMin: 1.78, acierto: 58 }] };
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football', CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football';
const coma = (x, d) => (d == null ? String(x) : Number(x).toFixed(d)).replace('.', ','), esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const js = async (f, u) => { const r = await f(u, { headers: { accept: 'application/json', 'user-agent': 'betpro-avisos/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u.split('?')[0]}`); return r.json(); };
const dia = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, ''), mediana = (v) => { const x = [...v].sort((a, b) => a - b); return x.length ? x[Math.floor((x.length - 1) / 2)] : null; };
/** Línea principal previa (mediana de casas, sin las «Live»): { total, ventaja } con la ventaja en positivo; null si falta alguna. */
export function lineas(items) {
  const x = (items || []).filter((o) => !/live/i.test(o.provider?.name || '')), t = mediana(x.map((o) => Number(o.overUnder)).filter((v) => v >= 20 && v <= 100)), h = mediana(x.map((o) => Number(o.spread)).filter((v) => Number.isFinite(v) && v && Math.abs(v) <= 80));
  return t == null || h == null ? null : { total: t, ventaja: Math.abs(h), favorito: h < 0 ? 'local' : 'visitante' };
}
/** Puntos que las dos líneas juntas le dejan al débil. */
export const alDebil = (l) => (l.total - l.ventaja) / 2;
export async function buscar(ahora = Date.now(), f = globalThis.fetch, log = console.log, R = REGLA) {
  const V = new Map(), C = { partidos: 0, conLinea: 0, cumplen: 0 }, out = [], [min, max] = R.horas;
  for (const d of new Set([-12, 0, 12, max].map((h) => dia(+ahora + h * 3600e3)))) for (const g of [80, 81]) for (const e of (await js(f, `${ESPN}/scoreboard?dates=${d}&groups=${g}&limit=400`)).events || []) V.set(e.id, e);
  for (const e of V.values()) {
    const c = e.competitions?.[0], h = (Date.parse(e.date) - ahora) / 3600e3, eq = (l) => c?.competitors?.find((x) => x.homeAway === l)?.team?.displayName; if (!c || h < min || h > max || e.status?.type?.state !== 'pre' || !eq('home') || !eq('away')) continue;
    C.partidos++; const l = lineas((await js(f, `${CORE}/events/${e.id}/competitions/${e.id}/odds`).catch(() => ({}))).items) || lineas(c.odds); if (!l) continue; C.conLinea++;
    if (alDebil(l) > R.corte) continue; C.cumplen++; out.push({ id: String(e.id), inicio: new Date(e.date).toISOString(), local: eq('home'), visitante: eq('away'), ...l });
  }
  log(`universitario, gran favorito: ${JSON.stringify(C)}`); return out.sort((a, b) => alDebil(a) - alDebil(b));
}
export function preparar(p) { const base = Math.ceil(p.total + 0.5) - 0.5, pel = REGLA.escalera.map((e) => ({ ...e, linea: base + e.puntos })); return { p, pel, elegida: pel[0] }; }
export function texto(a, importe, num = null, ahora = Date.now()) {
  const { p, pel } = a, m = pel[0], c = cuando(p.inicio, ahora), fav = p.favorito === 'local' ? p.local : p.visitante;
  return `🚨🏈🚨 <b>APUESTA CON DINERO · GRAN FAVORITO UNIVERSITARIO</b> 🚨🏈🚨\n━━━━━━━━━━━━━━━━\n📅 <b>${c.fecha} · ${c.hora}</b> (hora España)\n⏳ <b>${c.falta}</b> · PREPARTIDO, <u>no es en directo</u>\n` + (num ? `🔢 Pick nº ${num} de hoy\n` : '') +
    `━━━━━━━━━━━━━━━━\n🏈 <b>${esc(p.visitante)} @ ${esc(p.local)}</b>\nFútbol americano universitario (NCAA)\n\n` +
    `🎯 <b>MÁS de ${coma(m.linea)} puntos</b> · importe <b>${eur(importe)}</b>${horquilla() ? ` (confianza ${confianza(REGLA.est)})` : ''}\n✅ Cuota mínima: <b>${coma(m.cuotaMin, 2)}</b>\n🛡️ Acierta unas <b>${m.acierto} de cada 100</b>\n\n` +
    `<b>DÓNDE</b>\n🟢 <b>Bet365</b> → Fútbol americano → NCAA → partido → Total de puntos (alternativos)\n🟡 Betfair Exchange, solo si lo tiene: a ${minBetfair(m.cuotaMin)} o más\nSi te dan una línea más baja con esa cuota, mejor. Más alta, no.\n\n` +
    `<b>¿No está o no llega?</b> Prueba, en este orden:\n${pel.slice(1).map((e, i) => `${i + 2}ª <b>Más de ${coma(e.linea)}</b> a <b>${coma(e.cuotaMin, 2)}</b> o más · acierta ${e.acierto} de cada 100`).join('\n')}\n👉 <b>Solo una, no las sumes.</b> Si ninguna llega, déjala pasar.\n\n` +
    `🏈 Por qué: la casa da a ${esc(fav)} ${coma(p.ventaja)} puntos de ventaja y un total de solo ${coma(p.total)}. Con esas dos líneas el rival haría unos ${Math.max(0, Math.round(alDebil(p)))} puntos. Cuando pasa eso, el total suele quedarse corto.`;
}
export function ficha(a, importe, ahora = new Date()) {
  const { p, elegida: m, pel } = a;
  return { id: `ncaaf-${p.id}-cero`, tipo: 'ncaaf', especialista: REGLA.est, enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.visitante} @ ${p.local}`, seleccion: `Más de ${coma(m.linea)} puntos (gran favorito)`, cuota: m.cuotaMin, importe, estado: 'pendiente',
    resolver: { evento: p.id, lado: 'OVER', linea: m.linea, otras: pel.slice(1).map((e) => e.linea), total: p.total, ventaja: p.ventaja } };
}
export async function avisar(libro, { ahora = new Date(), f = globalThis.fetch, enviar = enviarTelegram, id = () => ultimoId, prueba = false, log = console.log, sinc = sincronizar, pausa = (e) => enPausa(e) } = {}) {
  const hechos = new Set(leer(libro, 4).map((r) => r.id)), q = pausa(REGLA.est); let n = 0, papel = 0;
  for (const p of await buscar(+ahora, f, log)) {
    const a = preparar(p), importe = stakeValor(REGLA.est, 0, a.elegida.cuotaMin), r = ficha(a, q ? 0 : importe, ahora); if (hechos.has(r.id)) continue;
    if (prueba) { log(texto(a, importe, 1, +ahora).replace(/<[^>]+>/g, '') + '\n'); n++; continue; }
    if (q) { anotar(libro, [{ ...r, papel: true }]); papel++; continue; }
    const num = siguienteNumero(libro, ahora); if (!(await enviar(texto(a, importe, num, +ahora), { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); continue; }
    anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, id()); n++;
  }
  if (!prueba && n + papel) sinc(libro, 'Picks universitario (gran favorito)');
  log(`universitario, gran favorito: ${n} avisos, ${papel} en papel`); return n;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { const L = process.argv[2] || 'registro'; cargarSalud(L); avisar(L, { prueba: process.argv.includes('--prueba') }).catch((e) => { console.error(e.message); process.exitCode = 1; }); }
