// Piloto «empate con valor» (en PRUEBA, sin dinero). Cada revisión mira los partidos que empiezan dentro de 40-80 minutos,
// en cualquier liga del mundo que tenga cuota de Bet365 y de Pinnacle (o Betfair) en API-Football, y compara el empate:
// valor = cuota Bet365 × probabilidad justa (Pinnacle sin margen) − 1.  Probado con cuotas reales de cierre en 38 ligas,
// 2019-2026: rentable sobre todo en la última hora (cuando salen las alineaciones y Bet365 tarda en mover el empate).
// Cada aviso se apunta y, al acabar el partido, se anota si fue empate: balance diario y por ligas para aprender de los fallos.
// Uso: API_FOOTBALL_KEY=… TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… node src/empates.mjs [empates.json]
import fs from 'node:fs';

export const MIN_CUOTA = 2.0, MAX_CUOTA = 4.5, MAX_AVISOS_DIA = 10, APUESTA = 20;
// Ligas preferidas primero (más probadas o que le gustan al usuario); el resto después.
const AMERICA = /usa|united states|canada|mexico|brazil|argentina|chile|colombia|peru|uruguay|paraguay|ecuador|bolivia|venezuela|costa|guatemala|honduras|salvador|panama|jamaica|australia|new.zealand/i;
const PRIORIDAD = /argentina|brazil|chile|colombia|uruguay|paraguay|peru|ecuador|bolivia|mexico|australia|new-zealand|new zealand|england|spain|italy|germany|france|portugal|netherlands|belgium|scotland|turkey|greece|romania|poland|austria|switzerland|denmark|sweden|norway|japan|china|usa/i;

export function cuotas1x2(bookmakers, id) {
  const b = (bookmakers || []).find((x) => x.id === id);
  const bet = b?.bets?.find((x) => x.id === 1 || /match winner/i.test(x.name || ''));
  if (!bet) return null;
  const v = (n) => Number(bet.values?.find((x) => x.value === n)?.odd);
  const o = { H: v('Home'), D: v('Draw'), A: v('Away') };
  return o.H > 1 && o.D > 1 && o.A > 1 ? o : null;
}
// Valor del empate en Bet365 frente a la referencia justa (Pinnacle = 4; si no hay, Betfair = 3)
export function valorEmpate(bookmakers) {
  const b365 = cuotas1x2(bookmakers, 8);
  let ref = cuotas1x2(bookmakers, 4), refNombre = 'Pinnacle';
  if (!ref) { ref = cuotas1x2(bookmakers, 3); refNombre = 'Betfair'; }
  if (!b365 || !ref) return null;
  const s = 1 / ref.H + 1 / ref.D + 1 / ref.A, pD = (1 / ref.D) / s;
  return { b365D: b365.D, refNombre, refD: ref.D, justa: Math.round(100 / pD) / 100, pD, valor: b365.D * pD - 1 };
}
export function apuestaValida(v) { return v && v.valor >= 0 && v.b365D >= MIN_CUOTA && v.b365D < MAX_CUOTA; }
export const NOMBRE_1X2 = { H: 'GANA LOCAL', D: 'EMPATE', A: 'GANA VISITANTE' };
// Referencia justa: Pinnacle (4); si no, Betfair (3); si no, la MEDIA de todas las demás casas (mín. 4) sin margen.
// Reglas (probadas con cuotas reales de cierre, 38 ligas): empate ≥ 0 % con Pinnacle/Betfair o ≥ 2 % con la media
// (cuota 2.0-4.5); local ≥ 4 % solo con Pinnacle/Betfair (cuota 1.5-4.5). El visitante no aguanta: no se usa.
export function referencia(bookmakers) {
  for (const [id, n] of [[4, 'Pinnacle'], [3, 'Betfair']]) { const r = cuotas1x2(bookmakers, id); if (r) return { ...r, nombre: n, fuerte: true }; }
  const otras = (bookmakers || []).filter((b) => b.id !== 8).map((b) => cuotas1x2(bookmakers, b.id)).filter(Boolean);
  if (otras.length < 4) return null;
  const p = { H: 0, D: 0, A: 0 };
  for (const o of otras) { const s = 1 / o.H + 1 / o.D + 1 / o.A; for (const k of 'HDA') p[k] += (1 / o[k]) / s / otras.length; }
  return { H: 1 / p.H, D: 1 / p.D, A: 1 / p.A, nombre: `media de ${otras.length} casas`, fuerte: false };
}
export function valor1x2(bookmakers) {
  const b365 = cuotas1x2(bookmakers, 8), ref = referencia(bookmakers);
  if (!b365 || !ref) return null;
  const s = 1 / ref.H + 1 / ref.D + 1 / ref.A;
  const op = ['H', 'D', 'A'].map((k) => { const p = (1 / ref[k]) / s; return { k, cuota: b365[k], p, justa: Math.round(100 / p) / 100, valor: b365[k] * p - 1, refNombre: ref.nombre, fuerte: ref.fuerte }; });
  const validas = op.filter((o) => o.k === 'D' ? o.valor >= (o.fuerte ? 0 : 0.02) && o.cuota >= 2.0 && o.cuota < 4.5
    : o.k === 'H' ? o.fuerte && o.valor >= 0.04 && o.cuota >= 1.5 && o.cuota < 4.5 : false);
  return validas.length ? validas.sort((a, b) => b.valor - a.valor)[0] : { ninguna: true, mejor: op.sort((a, b) => b.valor - a.valor)[0] };
}
export function mensaje1x2(f, o) {
  const hora = new Date(f.ko).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
  return `🎯 <b>${NOMBRE_1X2[o.k]} CON VALOR</b> · <i>prueba, sin dinero</i>\n${f.liga}\n<b>${f.local} – ${f.visit}</b> · empieza a las ${hora}\n` +
    `Bet365 paga <b>${o.cuota.toFixed(2)}</b>; lo justo (${o.refNombre} sin margen) es ${o.justa.toFixed(2)} → ventaja ${(o.valor * 100).toFixed(1)} %\n` +
    `👉 Solo si Bet365 sigue pagando <b>≥ ${o.justa.toFixed(2)}</b>. Gana a la larga, no cada día.`;
}
export function mensajeEmpate(f, v) {
  const hora = new Date(f.ko).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
  return `🎯 <b>EMPATE CON VALOR</b> · <i>prueba, sin dinero</i>\n${f.liga}\n<b>${f.local} – ${f.visit}</b> · empieza a las ${hora}\n` +
    `Bet365 paga el empate a <b>${v.b365D.toFixed(2)}</b>; lo justo (${v.refNombre} sin margen) es ${v.justa.toFixed(2)} → ventaja ${(v.valor * 100).toFixed(1)} %\n` +
    `👉 Solo si Bet365 sigue pagando <b>≥ ${Math.max(v.justa, MIN_CUOTA).toFixed(2)}</b>. Se acierta ~1 de cada 3: gana a la larga, no cada día.`;
}
export function balance(hist) {
  const c = hist.filter((h) => h.res != null);
  const g = c.reduce((s, h) => s + (h.res ? (h.b365D - 1) * APUESTA : -APUESTA), 0);
  return { n: c.length, aciertos: c.filter((h) => h.res).length, beneficio: Math.round(g) };
}
async function main() {
  const key = (process.env.API_FOOTBALL_KEY || '').trim();
  const tok = ((process.env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0];
  const chat = ((process.env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0];
  if (!key) { console.log('Falta API_FOOTBALL_KEY'); return; }
  const file = process.argv[2] || 'empates.json';
  let st = {}; try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  st.revisados ||= {}; st.hist ||= [];
  let quedan = 100;
  const get = async (path) => {
    const r = await fetch(`https://v3.football.api-sports.io${path}`, { headers: { 'x-apisports-key': key } });
    const q = r.headers.get('x-ratelimit-requests-remaining'); if (q != null) quedan = Number(q);
    const j = await r.json(); if (j.errors && Object.keys(j.errors).length) throw new Error(JSON.stringify(j.errors)); return j;
  };
  const enviar = async (txt) => {
    if (!tok || !chat) return console.log('(sin Telegram)', txt.replace(/<[^>]+>/g, ''));
    const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: txt, parse_mode: 'HTML', disable_web_page_preview: true }) });
    console.log((await r.json().catch(() => ({}))).ok ? 'Telegram: enviado' : 'Telegram: ERROR');
  };
  const ahora = Date.now(), hoy = new Date().toISOString().slice(0, 10);
  // 1) partidos del día (1 consulta al día)
  const lista = (r) => (r || []).filter((f) => f.fixture?.status?.short === 'NS' && !/women|u1\d|u2\d|youth|reserve/i.test(`${f.league?.name} ${f.teams?.home?.name} ${f.teams?.away?.name}`))
    .map((f) => ({ id: f.fixture.id, ko: f.fixture.date, liga: `${f.league.country} - ${f.league.name}`, lid: f.league.id, temp: f.league.season, local: f.teams.home.name, visit: f.teams.away.name }));
  if (st.dia !== hoy || st.version !== 2) {
    st.partidos = lista((await get(`/fixtures?date=${hoy}`)).response);
    if (st.dia !== hoy) { st.avisosHoy = 0; st.manana = false; }
    st.dia = hoy; st.version = 2;
    for (const k of Object.keys(st.revisados)) if (ahora - st.revisados[k] > 3 * 86400_000) delete st.revisados[k];
    console.log(`partidos de hoy: ${st.partidos.length}`);
  }
  // A partir de las 21:00 UTC se añaden los de mañana (en UTC): son los de la noche americana
  if (new Date().getUTCHours() >= 21 && !st.manana) {
    const man = new Date(ahora + 86400_000).toISOString().slice(0, 10);
    const extra = lista((await get(`/fixtures?date=${man}`)).response).filter((f) => Date.parse(f.ko) - ahora < 8 * 3600_000);
    st.partidos.push(...extra); st.manana = true; console.log(`partidos de esta noche (fecha UTC de mañana): ${extra.length}`);
  }
  // 2) los que empiezan en 40-80 minutos: cuotas de Bet365 y Pinnacle (1 consulta por partido; reserva consultas para el directo)
  const ventana = (st.partidos || []).filter((f) => { const m = (Date.parse(f.ko) - ahora) / 60000; return m >= 40 && m <= 80 && !st.revisados[f.id]; });
  // Una consulta trae las cuotas de TODOS los partidos de esa liga ese día: se agrupa por liga (América y Oceanía primero)
  const grupos = new Map();
  for (const f of ventana) { const k = `${f.lid}|${f.temp}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(f); }
  const peso = (fs) => (AMERICA.test(fs[0].liga) ? 2 : 0) + (PRIORIDAD.test(fs[0].liga) ? 1 : 0) + fs.length / 100;
  const orden = [...grupos.values()].sort((a, b) => peso(b) - peso(a));
  const noche = new Date().getUTCHours() >= 22 || new Date().getUTCHours() < 4;
  const maxCons = quedan > 45 ? (noche ? 8 : 5) : quedan > 30 ? 3 : quedan > 22 ? 1 : 0;
  console.log(`en la ventana: ${ventana.length} partidos en ${grupos.size} ligas · consultas para cuotas: ${maxCons} · quedan ${quedan}`);
  let usadas = 0;
  for (const fs of orden) {
    if (usadas >= maxCons) break;
    const porId = new Map();
    for (let page = 1; page <= 2 && usadas < maxCons; page++) {
      let j = null;
      try { j = await get(`/odds?league=${fs[0].lid}&season=${fs[0].temp}&date=${fs[0].ko.slice(0, 10)}&page=${page}`); usadas++; } catch (e) { console.log('sin cuotas', e.message); break; }
      for (const r of j.response || []) porId.set(r.fixture?.id, r.bookmakers);
      if (fs.every((f) => porId.has(f.id)) || (j.paging?.total || 1) <= page) break;
    }
    for (const f of fs) {
      st.revisados[f.id] = ahora;
      const v = valor1x2(porId.get(f.id));
      const ver = v?.ninguna ? v.mejor : v;
      console.log(`${f.liga} · ${f.local} – ${f.visit}: ${ver ? `${ver.k} Bet365 ${ver.cuota} · justa ${ver.justa} · valor ${(ver.valor * 100).toFixed(1)} %${v.ninguna ? ' (no llega)' : ' → AVISO'}` : 'sin Bet365 o sin Pinnacle'}`);
      if (v && !v.ninguna && (st.avisosHoy || 0) < MAX_AVISOS_DIA) {
        await enviar(mensaje1x2(f, v)); st.avisosHoy = (st.avisosHoy || 0) + 1;
        st.hist.push({ id: f.id, ko: f.ko, liga: f.liga, partido: `${f.local} – ${f.visit}`, k: v.k, b365D: v.cuota, justa: v.justa, valor: v.valor, res: null });
      }
    }
  }
  // 3) resultados de los avisados (1 consulta para hasta 20 partidos acabados)
  const pend = st.hist.filter((h) => h.res == null && ahora - Date.parse(h.ko) > 2.5 * 3600_000).slice(0, 20);
  if (pend.length && quedan > 20) try {
    const j = await get(`/fixtures?ids=${pend.map((h) => h.id).join('-')}`);
    for (const f of j.response || []) {
      const h = st.hist.find((x) => x.id === f.fixture.id);
      if (h && /FT|AET|PEN/.test(f.fixture.status.short)) { const gh = f.score?.fulltime?.home ?? f.goals.home, ga = f.score?.fulltime?.away ?? f.goals.away; h.res = (h.k || 'D') === 'D' ? gh === ga : h.k === 'H' ? gh > ga : gh < ga; h.marcador = `${f.goals.home}-${f.goals.away}`; }
      if (h && /PST|CANC|ABD/.test(f.fixture.status.short)) h.res = undefined;
    }
    st.hist = st.hist.filter((h) => h.res !== undefined);
    const b = balance(st.hist), hoyH = st.hist.filter((h) => h.res != null && h.ko.slice(0, 10) === pend[0].ko.slice(0, 10));
    const bh = balance(hoyH);
    await enviar(`📒 <b>1X2 con valor · balance (prueba, ${APUESTA} € por aviso)</b>\n` +
      hoyH.map((h) => `${h.res ? '✅' : '❌'} ${({ H: '1', D: 'X', A: '2' })[h.k || 'D']} ${h.partido} ${h.marcador || ''} @${h.b365D}`).join('\n') +
      `\nEse día: ${bh.aciertos}/${bh.n} · ${bh.beneficio >= 0 ? '+' : ''}${bh.beneficio} €\nTotal de la prueba: ${b.aciertos}/${b.n} · <b>${b.beneficio >= 0 ? '+' : ''}${b.beneficio} €</b>`);
  } catch (e) { console.log('sin resultados', e.message); }
  if (st.hist.length > 500) st.hist = st.hist.slice(-500);
  fs.writeFileSync(file, JSON.stringify(st));
}
if (process.argv[1] && process.argv[1].endsWith('empates.mjs')) main().catch((e) => {
  if (/suspend/i.test(e.message)) { console.log('API-Football suspendida: piloto en pausa (los empates van por picks-gratis)'); return; }
  console.error(e.message); process.exitCode = 1;
});
