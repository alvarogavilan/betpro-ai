// Piloto «empate con valor» (en PRUEBA, sin dinero). Cada revisión mira los partidos que empiezan dentro de 40-80 minutos,
// en cualquier liga del mundo que tenga cuota de Bet365 y de Pinnacle (o Betfair) en API-Football, y compara el empate:
// valor = cuota Bet365 × probabilidad justa (Pinnacle sin margen) − 1.  Probado con cuotas reales de cierre en 38 ligas,
// 2019-2026: rentable sobre todo en la última hora (cuando salen las alineaciones y Bet365 tarda en mover el empate).
// Cada aviso se apunta y, al acabar el partido, se anota si fue empate: balance diario y por ligas para aprender de los fallos.
// Uso: API_FOOTBALL_KEY=… TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… node src/empates.mjs [empates.json]
import fs from 'node:fs';

export const MIN_CUOTA = 2.0, MAX_CUOTA = 4.5, MAX_AVISOS_DIA = 6, APUESTA = 20;
// Ligas preferidas primero (más probadas o que le gustan al usuario); el resto después.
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
  if (st.dia !== hoy) {
    const j = await get(`/fixtures?date=${hoy}`);
    st.partidos = (j.response || []).filter((f) => f.fixture?.status?.short === 'NS' && !/women|u1\d|u2\d|youth|reserve/i.test(`${f.league?.name} ${f.teams?.home?.name} ${f.teams?.away?.name}`))
      .map((f) => ({ id: f.fixture.id, ko: f.fixture.date, liga: `${f.league.country} - ${f.league.name}`, local: f.teams.home.name, visit: f.teams.away.name }));
    st.dia = hoy; st.avisosHoy = 0;
    for (const k of Object.keys(st.revisados)) if (ahora - st.revisados[k] > 3 * 86400_000) delete st.revisados[k];
    console.log(`partidos de hoy: ${st.partidos.length}`);
  }
  // 2) los que empiezan en 40-80 minutos: cuotas de Bet365 y Pinnacle (1 consulta por partido; reserva consultas para el directo)
  const ventana = (st.partidos || []).filter((f) => { const m = (Date.parse(f.ko) - ahora) / 60000; return m >= 40 && m <= 80 && !st.revisados[f.id]; })
    .sort((a, b) => (PRIORIDAD.test(b.liga) - PRIORIDAD.test(a.liga)));
  const maxRev = quedan > 45 ? 4 : quedan > 30 ? 2 : 0;
  console.log(`en la ventana: ${ventana.length} · se revisan ${Math.min(maxRev, ventana.length)} · quedan ${quedan} consultas`);
  for (const f of ventana.slice(0, maxRev)) {
    st.revisados[f.id] = ahora;
    let v = null;
    try { const j = await get(`/odds?fixture=${f.id}`); v = valorEmpate(j.response?.[0]?.bookmakers); } catch (e) { console.log('sin cuotas', e.message); }
    console.log(`${f.liga} · ${f.local} – ${f.visit}: ${v ? `Bet365 ${v.b365D} · justa ${v.justa} · valor ${(v.valor * 100).toFixed(1)} %` : 'sin Bet365 o sin Pinnacle'}`);
    if (apuestaValida(v) && (st.avisosHoy || 0) < MAX_AVISOS_DIA) {
      await enviar(mensajeEmpate(f, v)); st.avisosHoy = (st.avisosHoy || 0) + 1;
      st.hist.push({ id: f.id, ko: f.ko, liga: f.liga, partido: `${f.local} – ${f.visit}`, b365D: v.b365D, justa: v.justa, valor: v.valor, res: null });
    }
  }
  // 3) resultados de los avisados (1 consulta para hasta 20 partidos acabados)
  const pend = st.hist.filter((h) => h.res == null && ahora - Date.parse(h.ko) > 2.5 * 3600_000).slice(0, 20);
  if (pend.length && quedan > 20) try {
    const j = await get(`/fixtures?ids=${pend.map((h) => h.id).join('-')}`);
    for (const f of j.response || []) {
      const h = st.hist.find((x) => x.id === f.fixture.id);
      if (h && /FT|AET|PEN/.test(f.fixture.status.short)) { h.res = f.goals.home === f.goals.away; h.marcador = `${f.goals.home}-${f.goals.away}`; }
      if (h && /PST|CANC|ABD/.test(f.fixture.status.short)) h.res = undefined;
    }
    st.hist = st.hist.filter((h) => h.res !== undefined);
    const b = balance(st.hist), hoyH = st.hist.filter((h) => h.res != null && h.ko.slice(0, 10) === pend[0].ko.slice(0, 10));
    const bh = balance(hoyH);
    await enviar(`📒 <b>Empate con valor · balance (prueba, ${APUESTA} € por aviso)</b>\n` +
      hoyH.map((h) => `${h.res ? '✅' : '❌'} ${h.partido} ${h.marcador || ''} @${h.b365D}`).join('\n') +
      `\nEse día: ${bh.aciertos}/${bh.n} · ${bh.beneficio >= 0 ? '+' : ''}${bh.beneficio} €\nTotal de la prueba: ${b.aciertos}/${b.n} · <b>${b.beneficio >= 0 ? '+' : ''}${b.beneficio} €</b>`);
  } catch (e) { console.log('sin resultados', e.message); }
  if (st.hist.length > 500) st.hist = st.hist.slice(-500);
  fs.writeFileSync(file, JSON.stringify(st));
}
if (process.argv[1] && process.argv[1].endsWith('empates.mjs')) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
