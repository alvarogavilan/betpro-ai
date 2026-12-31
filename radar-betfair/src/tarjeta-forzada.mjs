#!/usr/bin/env node
// Tarjeta forzada: a un jugador a una amarilla de la sanción le conviene verla cuando el partido que se perdería es fácil y el de después es grande.
//  1) lista:   cuenta las amarillas de liga de cada jugador con ESPN, saca a los apercibidos y mira sus dos partidos siguientes de la MISMA competición.
//  2) directo: en los partidos con candidatos sigue marcador, cambios y tarjetas desde el minuto 60 y calcula la probabilidad de amarilla hasta el final.
//  3) aviso:   uno por jugador, entre los minutos de la ventana. EN PAPEL (ACTIVA = false): se apunta y se liquida solo, no se manda nada a Telegram.
// Reglas, ventana y margen en tarjeta-forzada-reglas.json; probabilidad en tarjeta-forzada-modelo.json (scripts/comite/tarjeta_forzada/cuando). Solo información pública; «le conviene» no es «lo va a hacer».
// Uso: node src/tarjeta-forzada.mjs lista <datos> | directo <datos> <libro> | pendientes <datos>   (env DURACION_MIN)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, guardar, leer, marcarMensaje, siguienteNumero, sincronizar } from './registro.mjs';
import { enPausa, eur, horquilla } from './plan.mjs';
import { enviarTelegram, ultimoId } from './envio.mjs';

/** Con false no sale NADA por Telegram: solo papel. Pasa a true únicamente cuando haya prueba de precio (PROTOCOLO_2.md). */
export const ACTIVA = false;
export const EST = 'TARJETA_FORZADA';
const S = 'https://site.api.espn.com/apis/site/v2/sports/soccer', CORE = 'https://sports.core.api.espn.com/v2/sports/soccer';
const json = (n) => JSON.parse(fs.readFileSync(new URL(n, import.meta.url), 'utf8'));
export const REGLAS = json('./tarjeta-forzada-reglas.json'), MODELO = json('./tarjeta-forzada-modelo.json'), AVISO = REGLAS.aviso;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const c2 = (x) => Number(x).toFixed(2).replace('.', ',');
const lados = (c) => ['home', 'away'].map((l) => c?.competitors?.find((x) => x.homeAway === l));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function js(f, url) {
  for (let i = 0; ; i++) {
    try {
      const r = await f(url, { headers: { accept: 'application/json', 'user-agent': 'betpro-avisos/1.0' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { const e = new Error(`ESPN ${r.status} ${url.split('/soccer/')[1]}`); e.estado = r.status; throw e; }
      return await r.json();
    } catch (e) { if (i >= 1 || [400, 403, 404, 429].includes(e.estado)) throw e; await dormir(1500); }
  }
}

// ------------------------------------------------------------------ 1) LISTA DIARIA
/** Partido de ESPN (marcador) → ficha corta: [minuto, id, nombre, equipo, 'A' amarilla | 'R' roja, puesto] en t. */
export function resumirEvento(e) {
  const c = e?.competitions?.[0], [h, a] = lados(c), st = c?.status || e?.status; if (!h || !a) return null;
  const eq = (x) => ({ id: String(x.team?.id ?? x.id), n: x.team?.displayName, g: Number(x.score) || 0 });
  return { id: String(e.id), f: new Date(e.date).toISOString(), st: st?.type?.state, ok: !!st?.type?.completed, fase: e.season?.slug || '', h: eq(h), a: eq(a),
    t: (c.details || []).filter((d) => d.yellowCard || d.redCard).flatMap((d) => { const p = d.athletesInvolved?.[0]; return p?.id ? [[d.clock?.displayValue || '', String(p.id), p.displayName || p.shortName, String(d.team?.id ?? p.team?.id ?? ''), d.redCard ? 'R' : 'A', p.position || '']] : []; }) };
}
/** Amarilla y roja al mismo jugador: ¿doble amarilla (no cuenta para el ciclo) o amarilla más roja directa (la amarilla sí cuenta)? Lo dice el texto del resumen. */
export const esDoble = (resumen, jugador) => (resumen?.keyEvents || []).some((k) => /second yellow/i.test(k.text || '') && String(k.participants?.[0]?.athlete?.id) === String(jugador));
const mesDe = (t) => new Date(t).toISOString().slice(0, 7).replace('-', '');
export function meses(desde, hasta) { const o = [], d = new Date(Date.UTC(new Date(desde).getUTCFullYear(), new Date(desde).getUTCMonth(), 1)); for (; +d <= hasta && o.length < 30; d.setUTCMonth(d.getUTCMonth() + 1)) o.push(mesDe(d)); return o; }
/** Temporada (con la anterior, para el Elo) de una liga. Los meses ya cerrados salen de la caché y no se vuelven a bajar. */
export async function temporada(liga, dir, ahora = Date.now(), f = globalThis.fetch, log = console.log) {
  const fich = path.join(dir, 'cache', `${liga}.json`); let C = {}; try { C = JSON.parse(fs.readFileSync(fich, 'utf8')); } catch {}
  C.meses ??= {}; let bajados = 0;
  const L = (await js(f, `${S}/${liga}/scoreboard`)).leagues?.[0]?.season; if (!L?.startDate) throw new Error('sin temporada');
  const ini = Date.parse(L.startDate), fin = Math.min(Date.parse(L.endDate) + 40 * 864e5, ahora + 75 * 864e5), antes = ini - 365 * 864e5;
  for (const m of meses(antes, Math.max(fin, ini))) {
    const cierre = Date.UTC(+m.slice(0, 4), +m.slice(4), 4); if (C.meses[m]?.cerrado) continue;       // cerrado: el mes acabó hace más de 3 días
    const E = ((await js(f, `${S}/${liga}/scoreboard?dates=${m}&limit=500`)).events || []).map(resumirEvento).filter(Boolean); bajados++;
    const viejas = new Map((C.meses[m]?.E || []).map((e) => [e.id, e]));
    for (const e of E) for (const x of e.t) if (x[4] === 'R' && e.ok && Date.parse(e.f) >= ini && e.t.some((y) => y[1] === x[1] && y[4] === 'A')) {
      const v = viejas.get(e.id)?.t.find((y) => y[1] === x[1] && 'DR'.includes(y[4]) && y[6]); if (v) { x[4] = v[4]; x[6] = 1; continue; }
      try { x[4] = esDoble(await js(f, `${S}/${liga}/summary?event=${e.id}`), x[1]) ? 'D' : 'R'; x[6] = 1; bajados++; } catch { x[4] = 'D'; }     // si no se sabe, lo normal es la doble amarilla
    }
    C.meses[m] = { cerrado: ahora > cierre && E.every((e) => e.st === 'post'), E };
  }
  for (const m of Object.keys(C.meses)) if (m < mesDe(antes)) delete C.meses[m];
  fs.mkdirSync(path.dirname(fich), { recursive: true }); fs.writeFileSync(fich, JSON.stringify(C));
  const T = [...new Map(Object.values(C.meses).flatMap((m) => m.E).map((e) => [e.id, e])).values()].sort((a, b) => a.f.localeCompare(b.f) || a.id.localeCompare(b.id));
  log(`${liga}: ${T.length} partidos, ${bajados} descargas`);
  return { liga, ini, E: T };
}
/** Elo de liga, como en el estudio (K 20, casa 65, todos empiezan en 1500). */
export function elo(E) {
  const R = {}; for (const e of E) { if (!e.ok) continue; const a = R[e.h.id] ?? 1500, b = R[e.a.id] ?? 1500, s = e.h.g > e.a.g ? 1 : e.h.g === e.a.g ? 0.5 : 0, d = 20 * (s - 1 / (1 + 10 ** (-(a + 65 - b) / 400))); R[e.h.id] = a + d; R[e.a.id] = b - d; }
  return R;
}
/** Amarillas que cuentan para la sanción, por jugador: la doble amarilla y la roja van aparte. */
export function contar(E, desde, regla = {}) {
  const J = new Map(), jug = {};
  for (const e of E) {
    if (!e.ok || Date.parse(e.f) < desde || (regla.copa && /qualif|play-?off-round|preliminar|playoffs?$/i.test(e.fase) && !/knockout/i.test(e.fase))) continue;
    for (const l of ['h', 'a']) jug[e[l].id] = (jug[e[l].id] || 0) + 1;
    for (const id of new Set(e.t.map((x) => x[1]))) {
      const x = e.t.filter((y) => y[1] === id), eq = x[0][3], q = J.get(id) || { id, amarillas: 0, dobles: 0, rojas: 0 };
      if (![e.h.id, e.a.id].includes(eq)) continue;
      if (q.equipo && q.equipo !== eq) q.cambioClub = true;
      const doble = x.some((y) => y[4] === 'D') || x.filter((y) => y[4] === 'A').length > 1, roja = x.some((y) => y[4] === 'R');
      if (doble) q.dobles++; else if (x.some((y) => y[4] === 'A')) q.amarillas++; if (roja) q.rojas++;
      Object.assign(q, { nombre: x[0][2], equipo: eq, puesto: x[0][5] || q.puesto, ultima: e.f, expulsadoEn: doble || roja ? e.id : null }); J.set(id, q);
    }
  }
  return { J: [...J.values()], jugados: jug };
}
/** ¿Está a una de la sanción en el partido número `jornada` de su equipo? Devuelve la amarilla que le haría cumplirla, o null. */
export function apercibido(amarillas, jornada, regla) { const u = amarillas + 1; if (!regla.umbral.includes(u)) return null; const h = regla.hastaJornada?.[u]; return h && jornada > h ? null : u; }
const derbiDe = (a, b, D = REGLAS.derbis) => D.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/** Qué le conviene según los dos partidos que vienen (P1 = el que se perdería, P2 = el de después). Mismos cortes que el estudio: grande = 4 con más Elo; fácil = mitad de abajo; equipo grande = 20 % con más Elo. */
export function valorar({ equipo, P1, P2, R, otros = [], derbis = REGLAS.derbis }) {
  const orden = Object.entries(R).sort((a, b) => b[1] - a[1]).map((x) => x[0]), n = orden.length, k = (id) => { const i = orden.indexOf(id); return i < 0 ? n : i; };
  const mira = (P) => { if (!P) return null; const riv = P.h.id === equipo.id ? P.a : P.h, i = k(riv.id); return { id: P.id, f: P.f, rival: riv.n, casa: P.h.id === equipo.id, puesto: i + 1, grande: i < 4, facil: i >= n / 2, derbi: derbiDe(equipo.n, riv.n, derbis) }; };
  const p1 = mira(P1), p2 = mira(P2), grande = k(equipo.id) < Math.max(1, Math.round(n * 0.2));
  const europa = p1 && otros.find((o) => Math.abs(Date.parse(o.f) - Date.parse(p1.f)) <= 4 * 864e5) || null;
  const facil = !!p1 && p1.facil && !p1.derbi, gordo = !!p2 && (p2.grande || p2.derbi);
  const nivel = p1 && (p1.grande || p1.derbi) ? 'evita' : facil && gordo ? (grande ? 'A' : 'B') : facil && europa ? 'B' : '-';
  return { p1, p2, grande, puestoEquipo: k(equipo.id) + 1, nivel, europa: europa ? { f: europa.f, rival: europa.rival, copa: europa.copa } : null };
}
/** Lista de apercibidos con partido en los próximos `dias` días. */
const PUESTO = [[/^G/, 'POR'], [/^(CD|SW|D$)/, 'CEN'], [/^(LB|RB|LWB|RWB|WB)/, 'LAT'], [/^DM/, 'MCD'], [/^(CM|M$)/, 'MC'], [/^(LM|RM|AM|LW|RW)/, 'EXT'], [/^(CF|F|S$|ST|LF|RF)/, 'DEL']];
/** Puesto de ESPN → puesto del modelo. */
export const puestoDe = (x) => PUESTO.find(([r]) => r.test(x || ''))?.[1] || null;
/** Edad, puesto y minutos y amarillas de las tres últimas temporadas de liga (ESPN). Las temporadas pasadas quedan en caché. */
export async function fichaJugador(liga, ano, id, cache = {}, f = globalThis.fetch) {
  const F = cache[id] ||= {}; if (!F.edad) { const a = await js(f, `${CORE}/leagues/${liga}/seasons/${ano}/athletes/${id}`); F.edad = a.age || 26; F.puesto = a.position?.abbreviation || ''; }
  const T = []; for (const y of [ano, ano - 1, ano - 2]) {
    let t = F[y]; if (!t || y === ano) { t = [0, 0, 0, 0]; try { const X = Object.fromEntries(((await js(f, `${CORE}/leagues/${liga}/seasons/${y}/types/1/athletes/${id}/statistics`)).splits?.categories || []).flatMap((c) => c.stats || []).map((x) => [x.name, x.value])); t = [X.yellowCards || 0, X.minutes || 0, X.starts || 0, X.subOuts || 0]; } catch (e) { if (e.estado !== 404) throw e; } F[y] = t; }
    T.push(t);
  }
  const s = (i) => T.reduce((a, t) => a + t[i], 0); return { edad: F.edad, puesto: F.puesto, amarillas: s(0), minutos: s(1), ag: Math.round(1000 * (Math.max(0, s(2) - s(3)) + 3) / (s(2) + 5)) / 1000, oficiales: T[0][0] };
}
/** Tarjetas de cada equipo y las que provoca, frente a la media de la liga, y nivel de la liga (como en el modelo). */
export function tarjetasEquipos(E) {
  const T = {}, V = {}; let mu = 4.4; for (const e of E) { if (!e.ok) continue; const n = (id) => e.t.filter((x) => x[3] === id && 'AD'.includes(x[4])).length, h = n(e.h.id), a = n(e.a.id), p = (o, k, v) => { o[k] = 0.94 * (o[k] ?? 1) + (0.06 * v) / (mu / 2); };
    p(T, e.h.id, h); p(T, e.a.id, a); p(V, e.h.id, a); p(V, e.a.id, h); mu = 0.995 * mu + 0.005 * (h + a); }
  return { T, V, niv: Math.log(mu / 4.4) };
}
export async function lista(dir, { ahora = Date.now(), f = globalThis.fetch, log = console.log, dias = 7, reglas = REGLAS } = {}) {
  const T = {}, fallos = []; await Object.keys(reglas.ligas).reduce((p, l) => p.then(async () => { try { T[l] = await temporada(l, dir, ahora, f, log); } catch (e) { fallos.push(`${l}: ${e.message}`); log(`${l}: ${e.message}`); } }), Promise.resolve());
  const euro = {}; for (const l of Object.keys(T)) if (reglas.ligas[l].copa) for (const e of T[l].E) if (e.st === 'pre') for (const [x, y] of [[e.h, e.a], [e.a, e.h]]) (euro[x.id] ||= []).push({ f: e.f, rival: y.n, copa: reglas.ligas[l].nombre });
  const out = [];
  for (const [l, t] of Object.entries(T)) {
    const reg = reglas.ligas[l], act = t.E.filter((e) => Date.parse(e.f) >= t.ini), vivos = new Set(act.flatMap((e) => [e.h.id, e.a.id])), todos = elo(t.E), R = Object.fromEntries(Object.entries(todos).filter(([k]) => vivos.has(k)));
    const { J, jugados } = contar(t.E, t.ini, reg), K = tarjetasEquipos(t.E), ano = new Date(t.ini + 45 * 864e5).getUTCFullYear(), ff = path.join(dir, 'cache', `jugadores-${l}.json`); let cj = {}; try { cj = JSON.parse(fs.readFileSync(ff, 'utf8')); } catch {}
    for (const j of J) {
      const eq = act.flatMap((e) => [e.h, e.a]).find((x) => x.id === j.equipo), P = act.filter((e) => e.st !== 'post' && [e.h.id, e.a.id].includes(j.equipo) && Date.parse(e.f) > ahora - 3 * 3600e3);
      if (!P.length || Date.parse(P[0].f) > ahora + dias * 864e5 || (reg.copa && /semifinal|^final/i.test(P[0].fase))) continue;     // en Europa se borran tras los cuartos
      const jornada = (jugados[j.equipo] || 0) + 1, u = apercibido(j.amarillas, jornada, reg); if (!u) continue;
      const i1 = reg.diasSancion ? P.findIndex((e, i) => i && Date.parse(e.f) - Date.parse(P[0].f) >= (reg.diasSancion - 0.5) * 864e5) : 1, v = valorar({ equipo: eq, P1: P[i1], P2: P[i1 + 1], R, otros: reg.copa ? [] : euro[j.equipo], derbis: reglas.derbis }), riv = P[0].h.id === eq.id ? P[0].a : P[0].h, ln = (x) => Math.round(1e3 * Math.log(x ?? 1)) / 1e3, ult = act.filter((e) => e.ok && [e.h.id, e.a.id].includes(j.equipo)).at(-1);
      out.push({ liga: l, nombreLiga: reg.nombre, evento: P[0].id, inicio: P[0].f, local: P[0].h.n, visitante: P[0].a.n, jugador: j.nombre, jid: j.id, equipo: eq.n, eid: eq.id, puesto: j.puesto || '', lleva: j.amarillas, umbral: u, jornada,
        x: { dif_el: Math.round((R[eq.id] ?? 1500) - (R[riv.id] ?? 1500)) / 100, ltar: ln(K.T[eq.id]), lprov: ln(K.V[riv.id]), niv: Math.round(1e3 * K.niv) / 1e3, derbi: +derbiDe(eq.n, riv.n, reglas.derbis) }, nivel: v.nivel, grande: v.grande, puestoEquipo: v.puestoEquipo, siguiente: v.p1, despues: v.p2, europa: v.europa,
        ...(ult && j.expulsadoEn === ult.id ? { sancionado: true } : {}), ...(j.cambioClub ? { cambioClub: true } : {}) });
      const c = out.at(-1); if (!['A', 'B'].includes(c.nivel)) continue;
      try { c.ficha = await fichaJugador(l, ano, j.id, cj, f); c.p80 = Math.round(1e4 * probabilidad({ min: 80, dif: 0, casa: P[0].h.id === eq.id }, c)) / 1e4; } catch (e) { log(`${j.nombre}: sin ficha (${e.message})`); }
    }
    fs.writeFileSync(ff, JSON.stringify(cj));
  }
  const ord = { A: 0, B: 1, '-': 2, evita: 3 }; out.sort((a, b) => ord[a.nivel] - ord[b.nivel] || a.inicio.localeCompare(b.inicio) || (b.p80 || 0) - (a.p80 || 0));
  const L = { hecha: new Date(ahora).toISOString(), dias, fallos, apercibidos: out }; fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'lista.json'), JSON.stringify(L, null, 1) + '\n'); fs.writeFileSync(path.join(dir, 'lista.md'), textoLista(L)); return L;
}
const diaCorto = (f) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(f));
const rivalTxt = (p) => (p ? `${p.rival} (${p.casa ? 'casa' : 'fuera'}, ${p.derbi ? 'derbi' : p.grande ? 'grande' : p.facil ? 'fácil' : 'medio'}, ${p.puesto}.º)` : '—');
export function textoLista(L) {
  const T = { A: 'A · le conviene y juega en un equipo grande (es donde se notó)', B: 'B · le conviene por calendario, pero en equipos no grandes no se notó nada', '-': 'Sin interés de calendario', evita: 'Le conviene NO verla (se perdería un partido grande)' };
  return `# Apercibidos con partido en ${L.dias} días · ${L.hecha.slice(0, 16)}Z\n${L.apercibidos.length} jugadores a una amarilla de la sanción. Solo se vigilan en directo los del nivel A.${L.fallos.length ? `\nSin datos: ${L.fallos.join('; ')}` : ''}\n` +
    Object.entries(T).map(([n, t]) => { const x = L.apercibidos.filter((r) => r.nivel === n); return `\n## ${t} (${x.length})\n` + (x.length ? '| Partido | Jugador | Lleva | Se perdería | Después | Si llega limpio al 80 |\n|---|---|---|---|---|---|\n' + x.map((r) => `| ${r.nombreLiga} · ${diaCorto(r.inicio)} · ${r.local} – ${r.visitante} | **${r.jugador}** (${r.equipo}, ${r.puestoEquipo}.º)${r.sancionado ? ' ⛔ expulsado en el último' : ''}${r.cambioClub ? ' · cambió de club' : ''} | ${r.lleva} (la ${r.umbral}.ª sanciona) | ${rivalTxt(r.siguiente)} | ${rivalTxt(r.despues)}${r.europa ? ` · ${r.europa.copa} vs ${r.europa.rival}` : ''} | ${r.p80 ? `${(100 * r.p80).toFixed(1).replace('.', ',')} % · cuota ≥ ${c2(cuotaMinima(r.p80))}` : '—'} |`).join('\n') : '—') + '\n'; }).join('');
}

// ------------------------------------------------------------------ 2) DIRECTO
/** Estado del jugador en el partido a partir del resumen de ESPN. */
export function estadoDe(r, c) {
  const cp = r?.header?.competitions?.[0], st = cp?.status, [h, a] = lados(cp); if (!st || !h || !a) return null;
  const ro = (r.rosters || []).flatMap((q) => (q.roster || []).map((p) => ({ ...p, eq: String(q.team?.id ?? '') }))), yo = ro.find((p) => String(p.athlete?.id) === String(c.jid)), si = (v) => v === true || !!v?.didSub;
  const K = r.keyEvents || [], de = (k, i = 0) => String(k.participants?.[i]?.athlete?.id ?? ''), tarj = K.filter((k) => /yellow|red card/i.test(k.type?.text || ''));
  const mia = tarj.find((k) => de(k) === String(c.jid)) || (cp.details || []).find((d) => (d.yellowCard || d.redCard) && String(d.participants?.[0]?.athlete?.id) === String(c.jid)) || null;
  const cambio = K.find((k) => /substitution/i.test(k.type?.text || '') && de(k, 1) === String(c.jid)), entra = K.find((k) => /substitution/i.test(k.type?.text || '') && de(k) === String(c.jid)), mio = (k) => String(k.team?.id) === String(c.eid), ama = tarj.filter((k) => /yellow/i.test(k.type.text)), roj = tarj.filter((k) => /red/i.test(k.type.text));
  const gh = Number(h.score) || 0, ga = Number(a.score) || 0, casa = String(h.id ?? h.team?.id) === String(c.eid), clock = String(st.displayClock || ''), stats = Object.fromEntries((yo?.stats || []).map((x) => [x.name, x.value]));
  return { estado: st.type?.state, tipo: st.type?.name || '', acabado: !!st.type?.completed, parte: Number(st.period) || 0, min: Number((clock.match(/^(\d+)/) || [])[1] ?? NaN), reloj: clock, gl: gh, gv: ga, dif: casa ? gh - ga : ga - gh, casa,
    conAlineacion: ro.length > 0, campo: !!yo && (yo.starter === true || si(yo.subbedIn) || !!entra) && !si(yo.subbedOut) && !cambio, tarjeta: mia ? { min: mia.clock?.displayValue || '', wall: mia.wallclock || null, roja: /red/i.test(mia.type?.text || '') || !!mia.redCard } : null,
    fuera: cambio ? { min: cambio.clock?.displayValue || '', wall: cambio.wallclock || null } : si(yo?.subbedOut) ? { min: '', wall: null } : null, faltas: stats.foulsCommitted ?? null, puesto: yo?.position?.abbreviation || c.puesto || '', tarjetasEquipo: ama.filter(mio).length, tarjetasRival: ama.filter((k) => !mio(k)).length, rojasEquipo: roj.filter(mio).length, rojasRival: roj.filter((k) => !mio(k)).length, cambios: K.filter((k) => /substitution/i.test(k.type?.text || '') && mio(k)).length,
    suplente: !!entra, entro: entra ? parseInt(entra.clock?.displayValue, 10) || 0 : 0 };
}
const sig = (x) => 1 / (1 + Math.exp(-x)), log1 = (p) => Math.log(p / (1 - p));
function enMinuto(v, u, m, M) { let x = M.base[m].cte; for (const k in M.base[m]) if (k !== 'cte') x += M.base[m][k] * (v[k] || 0); for (const k in u) x += (M.conveniencia[m][k] || 0) * u[k]; return sig(x); }
/** Probabilidad de que vea tarjeta desde ahora hasta el final, sabiendo que sigue en el campo y sin tarjeta. e = estado del directo, c = jugador de la lista.
 *  Modelo de scripts/comite/tarjeta_forzada/cuando (de 60 a 85; entre dos minutos se interpola y del 85 al 90 baja con el tiempo que queda). Lo que ESPN no da (árbitro, capitán, racha) va a su valor medio. */
export function probabilidad(e, c, M = MODELO, R = REGLAS) {
  const F = c.ficha || {}, pos = puestoDe(e.puesto) || puestoDe(c.puesto) || puestoDe(F.puesto) || 'MC', dentro = !!R.modelo.ligas[c.liga], ap = M.amarillas_por_minuto_posicion[pos], ed = ((F.edad || 26) - 26) / 5, g = Math.max(-3, Math.min(3, e.dif || 0)), ta = e.tarjetasEquipo || 0, tr = e.tarjetasRival || 0;
  const v = { ...c.x, tasa: Math.log((((F.amarillas || 0) + 900 * ap) / ((F.minutos || 0) + 900)) * 90), ['p_' + pos]: 1, ed, ed2: ed * ed, casa: +!!e.casa, adif: Math.abs(c.x?.dif_el || 0), jo: (c.jornada || 19) / 38, exc: (c.lleva || 0) - 0.17 * (c.jornada || 19), ag: F.ag || 0.6,
    ta, tr, niv_t: (ta + tr) / 4 - 1, ra: e.rojasEquipo || 0, rr: e.rojasRival || 0, camb: e.cambios || 0, sup: +!!e.suplente, supm: e.suplente ? Math.max(0, e.min - e.entro) / 30 : 0, por_gana: +(pos === 'POR' && g > 0), ...(g ? { [(g < 0 ? 'm' : 'e') + Math.abs(g)]: 1 } : {}) };
  const s = c.siguiente, u = { una: 1, una_top: +c.grande, sig_gr: +!!(s && (s.grande || s.derbi)), sig_gr_top: +!!(c.grande && s && (s.grande || s.derbi)), sin_sig: +!s, le_conv: +(c.nivel === 'B' && !c.europa), jug: c.nivel === 'A' ? (dentro ? 1 : R.modelo.fueraDelAjuste) : 0 };
  const m = Math.min(85, Math.max(60, e.min)), a = Math.min(80, Math.floor(m / 5) * 5), w = (m - a) / 5, p = sig(log1(enMinuto(v, u, a, M)) * (1 - w) + log1(enMinuto(v, u, a + 5, M)) * w);
  return e.min > 85 ? p * Math.max(0.5, 1 - 0.07 * (e.min - 85)) : p;
}
export const cuotaMinima = (p, A = AVISO) => Math.ceil((A.margen / p) * 100 - 1e-9) / 100;
/** ¿Se avisa? Devuelve { p, cuota } o { no: motivo, ya: true si ese jugador se deja de vigilar }. */
export function decidir(c, e, A = AVISO) {
  if (!e) return { no: 'sin datos' };
  if (e.acabado || e.estado === 'post') return { no: 'partido acabado', ya: true };
  if (e.tarjeta) return { no: `ya tiene tarjeta (${e.tarjeta.min})`, ya: true };
  if (e.fuera) return { no: `cambiado ${e.fuera.min}`, ya: true };
  if (e.estado !== 'in' || !(e.min >= 0)) return { no: 'no está en juego' };
  if (e.parte > 2) return { no: 'prórroga', ya: true };                         // la apuesta es a los 90 minutos
  if (!e.conAlineacion) return { no: 'sin alineación' };
  if (!e.campo) return { no: 'no está en el campo' };
  if (e.parte < 2 || e.min < A.ventana[0]) return { no: 'pronto' };
  if (e.min > A.ventana[1]) return { no: 'tarde', ya: true };
  const p = probabilidad(e, c); if (p < A.pMin) return { no: `poca probabilidad (${(100 * p).toFixed(1)} %)`, p };
  return { p, cuota: cuotaMinima(p, A) };
}

// ------------------------------------------------------------------ 3) AVISO
export function porque(c) {
  const p = c.siguiente, d = c.despues, el = (x) => `${x.rival}${x.derbi ? ' (derbi)' : ''}`;
  return `lleva ${c.lleva} amarillas. Con la ${c.umbral}.ª se pierde el ${p ? `${el(p)}${p.facil ? ', que es fácil' : ''}` : 'siguiente'}${d ? ` y llega limpio al ${el(d)}` : ''}.`;
}
export function textoAviso(c, e, d, { activa = ACTIVA, num = null, importe = 0, A = AVISO } = {}) {
  return `${activa ? '' : '📝 <b>EN PAPEL: no apuestes</b>\n'}🟨 <b>${esc(c.jugador.toUpperCase())} · TARJETA</b>${num ? ` · nº ${num}` : ''}\n${esc(c.equipo)} · min ${e.min} · ${esc(c.local)} <b>${e.gl}-${e.gv}</b> ${esc(c.visitante)}\n` +
    `✅ Entra si paga <b>${c2(d.cuota)} o más</b>${activa && importe ? ` · <b>${eur(importe)}</b>` : ''} · hasta el min ${A.ventana[1]}\n\n` +
    `<b>Bet365</b> → En directo → partido → Jugadores / Tarjetas → «Jugador recibirá tarjeta»\n<b>Betfair</b> (Apuestas deportivas, no Exchange) → En directo → partido → Tarjetas\nSi el mercado está cerrado o no sale, déjalo.\n\n` +
    `Por qué: ${esc(porque(c))}\nAcierta unas ${Math.round(100 * d.p)} de cada 100: lo normal es fallar, por eso se pide cuota alta.`;
}
export function ficha(c, e, d, ahora = new Date(), importe = 0) {
  return { id: `tarj-${c.evento}-${c.jid}`, tipo: 'tarjeta', especialista: EST, enviado: ahora.toISOString(), inicio: c.inicio, partido: `${c.local} – ${c.visitante}`, seleccion: `Tarjeta a ${c.jugador} (min ${e.min}, iba ${e.gl}-${e.gv})`, cuota: d.cuota, importe, estado: 'pendiente',
    resolver: { liga: c.liga, evento: c.evento, jugador: c.jid, nombre: c.jugador, equipo: c.equipo, minuto: e.min, p: Math.round(d.p * 1e4) / 1e4, nivel: c.nivel, lleva: c.lleva, umbral: c.umbral, dif: e.dif, faltas: e.faltas, puesto: e.puesto } };
}
/** Segundos que hacen falta para abrir la casa y apostar: si la tarjeta o el cambio llegan antes, esa apuesta no se podía hacer y es nula. */
export const MARGEN_S = 60;
/** Resultado con el resumen de ESPN; null si no ha acabado. */
export function veredicto(r, R, enviado) {
  const e = estadoDe(r, { jid: R.jugador, eid: '' }); if (!e) return null; const marcador = `${e.gl}-${e.gv}`;
  if (/ABANDON|CANCEL|POSTPON|SUSPEND/i.test(e.tipo)) return { estado: 'nula', marcador, detalle: 'partido no acabado' };
  if (!e.acabado) return null;
  const s = (x) => (x?.wall ? Math.round((Date.parse(x.wall) - Date.parse(enviado)) / 1000) : null), t = s(e.tarjeta), f = s(e.fuera);
  if (e.tarjeta && t != null && t < MARGEN_S) return { estado: 'nula', marcador, detalle: `la tarjeta (${e.tarjeta.min}) llegó ${t < 0 ? 'antes del aviso' : `${t} s después del aviso`}: no daba tiempo` };
  if (!e.tarjeta && f != null && f < MARGEN_S) return { estado: 'nula', marcador, detalle: `lo cambiaron (${e.fuera.min}), sin tiempo para entrar` };
  if (e.tarjeta && parseInt(e.tarjeta.min, 10) < R.minuto && t == null) return { estado: 'nula', marcador, detalle: 'ya la tenía al avisar' };
  return e.tarjeta ? { estado: 'ganada', marcador, detalle: `${e.tarjeta.roja ? 'roja' : 'amarilla'} en el ${e.tarjeta.min}${t != null ? ` (${Math.round(t / 60)} min después del aviso)` : ''}` } : { estado: 'perdida', marcador, detalle: e.fuera ? `sin tarjeta; cambiado ${e.fuera.min}` : 'sin tarjeta' };
}
/** Liquida lo que hay en papel. Lo que vaya con dinero lo liquida el liquidador general, que además manda el resultado. */
export async function liquidar(libro, { ahora = new Date(), f = globalThis.fetch, log = console.log } = {}) {
  let n = 0; for (const r of leer(libro, 10).filter((x) => x.tipo === 'tarjeta' && x.papel && x.estado === 'pendiente')) {
    try { const v = veredicto(await js(f, `${S}/${r.resolver.liga}/summary?event=${r.resolver.evento}`), r.resolver, r.enviado); if (!v) continue; Object.assign(r, v, { liquidado: ahora.toISOString() }); guardar(r); n++; log(`liquidada ${r.id}: ${v.estado} · ${v.detalle}`); } catch (e) { log(`liquidar ${r.id}: ${e.message}`); }
  } return n;
}
/** Última mirada antes de avisar: el marcador trae las tarjetas entre 10 y 25 s antes que el resumen (medido el 31/12/2026). Devuelve su minuto o null. */
export async function tarjetaEnMarcador(c, f = globalThis.fetch) {
  try { const e = ((await js(f, `${S}/${c.liga}/scoreboard`)).events || []).find((x) => String(x.id) === String(c.evento)); return (e && resumirEvento(e)?.t.find((t) => t[1] === String(c.jid))?.[0]) || null; } catch { return null; }
}
/** Cada cuántos segundos se mira un partido según el minuto. */
export const ritmo = (min, A = AVISO) => (min >= A.ventana[0] - 3 ? 10 : 30);
/** Una vuelta de vigilancia. V = memoria { fuera: Set, avisados: Set, retrasos: [], vistos: Set, prox: {evento: ms} }. Devuelve los avisos hechos. */
export async function vuelta(C, V, { ahora = () => Date.now(), f = globalThis.fetch, log = console.log, avisar, A = AVISO } = {}) {
  const t0 = ahora(), por = {}, hechos = []; for (const c of C) { const k = `${c.evento}-${c.jid}`; if (V.fuera.has(k)) continue; const ini = Date.parse(c.inicio); if (t0 < ini + 60 * 60e3 || t0 > ini + 4 * 3600e3 || t0 < (V.prox[c.evento] || 0)) continue; (por[c.evento] ||= []).push(c); }
  await Promise.all(Object.entries(por).map(async ([ev, xs]) => {
    let r; try { r = await js(f, `${S}/${xs[0].liga}/summary?event=${ev}`); } catch (e) { log(`${ev}: ${e.message}`); V.prox[ev] = ahora() + (e.estado === 429 || e.estado === 403 ? 300e3 : 15e3); return; }
    const t = ahora(), nuevo = !V.vistos.has(ev); V.vistos.add(ev);
    for (const k of r.keyEvents || []) { if (!/yellow|red card|substitution/i.test(k.type?.text || '')) continue; const id = `${ev}-${k.id}`; if (V.vistos.has(id)) continue; V.vistos.add(id); if (!nuevo && k.wallclock) V.retrasos.push({ q: /subst/i.test(k.type.text) ? 'cambio' : 'tarjeta', s: Math.round((t - Date.parse(k.wallclock)) / 1000) }); }
    let min = 0; for (const c of xs) {
      const e = estadoDe(r, c), d = decidir(c, e, A), k = `${ev}-${c.jid}`; min = Math.max(min, e?.min || 0); if (e?.estado === 'in' && e.min < 60) { continue; }
      if (d.ya) { V.fuera.add(k); log(`${c.jugador}: se deja, ${d.no}`); } else if (d.cuota) { V.fuera.add(k); const ya = await tarjetaEnMarcador(c, f); if (ya) { log(`${c.jugador}: se deja, ya tiene tarjeta (${ya}, marcador)`); continue; } await avisar(c, e, d); hechos.push(c); } else if (V.motivo?.[k] !== d.no) { (V.motivo ||= {})[k] = d.no; log(`${c.jugador}: min ${e?.min} ${e?.gl}-${e?.gv}, ${d.no}`); }
    }
    V.prox[ev] = ahora() + ritmo(min, A) * 1000 - 500;
  }));
  return hechos;
}
/** Partidos con candidatos que aún están por vigilar en las próximas horas: decide si hace falta encadenar otro turno. */
export const pendientes = (L, ahora = Date.now(), horas = 6) => new Set(vigilables(L).filter((c) => Date.parse(c.inicio) + 105 * 60e3 > ahora && Date.parse(c.inicio) < ahora + horas * 3600e3).map((c) => c.evento)).size;
export const vigilables = (L, A = AVISO) => L.apercibidos.filter((c) => A.niveles.includes(c.nivel) && !c.sancionado);
const mediana = (x) => { const s = [...x].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
export async function directo(dir, libro, { f = globalThis.fetch, log = console.log, minutos = Number(process.env.DURACION_MIN || 340), enviar = enviarTelegram, sinc = sincronizar, activa = ACTIVA, reloj = () => Date.now(), espera = dormir, L = null, A = AVISO } = {}) {
  L ??= JSON.parse(fs.readFileSync(path.join(dir, 'lista.json'), 'utf8')); const fin = reloj() + minutos * 60e3, hechos = new Set(leer(libro, 4).map((r) => r.id)), V = { fuera: new Set(), vistos: new Set(), retrasos: [], prox: {} }, tardanzas = [];
  const C = vigilables(L, A).filter((c) => !hechos.has(`tarj-${c.evento}-${c.jid}`)), P = (c) => Date.parse(c.inicio) + 60 * 60e3, quedan = () => C.filter((c) => !V.fuera.has(`${c.evento}-${c.jid}`) && P(c) + 55 * 60e3 < fin && reloj() < Date.parse(c.inicio) + 4 * 3600e3);   // el que no cabe entero, para el turno siguiente
  log(`vigilo a ${C.length} jugadores en ${new Set(C.map((c) => c.evento)).size} partidos; hoy caben ${quedan().length}`); let pend = 0;
  const avisar = async (c, e, d) => {
    const t = reloj(), ahora = new Date(t), q = !activa || enPausa(EST), importe = q ? 0 : horquilla()?.[0] || 0, r = ficha(c, e, d, ahora, importe);
    if (q) { log(textoAviso(c, e, d, { activa: false, A }).replace(/<[^>]+>/g, '')); anotar(libro, [{ ...r, papel: true }]); } else {
      const num = siguienteNumero(libro, ahora); if (!(await enviar(textoAviso(c, e, d, { activa: true, num, importe, A }), { intentos: 2 }))) { log(`Telegram no respondió: ${r.id}`); V.fuera.delete(`${c.evento}-${c.jid}`); return; }
      anotar(libro, [{ ...r, num }]); marcarMensaje(libro, r.id, ultimoId);
    }
    tardanzas.push(reloj() - t); pend++;
  };
  while (reloj() < fin && quedan().length) {
    await vuelta(C, V, { ahora: reloj, f, log, avisar, A });
    if (pend) { sinc(libro, 'Tarjeta forzada (papel)'); pend = 0; }              // subir el libro tarda: siempre después de avisar
    const q = quedan(); if (!q.length) break; const prox = Math.min(...q.map((c) => Math.max(P(c), V.prox[c.evento] || 0))); await espera(Math.min(Math.max(1000, prox - reloj()), Math.max(1000, fin - reloj())));
  }
  const n = await liquidar(libro, { f, log, ahora: new Date(reloj()) }); if (n) sinc(libro, 'Tarjeta forzada: resultados');
  const x = (k) => V.retrasos.filter((r) => r.q === k).map((r) => r.s); log(`retraso de ESPN (mediana, s): tarjetas ${mediana(x('tarjeta'))} (n ${x('tarjeta').length}), cambios ${mediana(x('cambio'))} (n ${x('cambio').length}); hacer el aviso ${mediana(tardanzas)} ms`);
  return { avisos: tardanzas.length, retrasos: V.retrasos };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , modo, dir = 'tarjetas', libro = 'registro'] = process.argv;
  (async () => {
    if (modo === 'pendientes') { console.log(pendientes(JSON.parse(fs.readFileSync(path.join(dir, 'lista.json'), 'utf8')))); return; }
    if (modo === 'lista' || !fs.existsSync(path.join(dir, 'lista.json')) || Date.now() - Date.parse(JSON.parse(fs.readFileSync(path.join(dir, 'lista.json'), 'utf8')).hecha) > 5 * 3600e3) { const L = await lista(dir); console.log(textoLista(L)); }
    if (modo === 'directo') { await liquidar(libro); await directo(dir, libro); }
  })().catch((e) => { console.error(e); process.exitCode = 1; });
}
