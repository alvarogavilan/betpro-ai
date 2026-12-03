// Avisos automáticos del método «gol en la 1ª parte» (probado a ciegas: 75,3 % de acierto en oct-nov 2026).
// Cada pocos minutos: partidos en directo (API-Football) que van 0-0 entre el minuto 6 y el 20 -> se cruzan con la
// biblioteca (analizador/fc.json, 266 ligas) igual que la app: liga + 0,7·(equipos − liga) + 0,2·(racha − histórico).
// Si la probabilidad es ≥ 66 % y la liga es apta (≥ 74 % de gol en la 1ª parte), aviso por Telegram con los remates.
// Amistosos de clubes y copas: se valoran con el histórico de cada club en su liga (media de las dos ligas).
// Uso: API_FOOTBALL_KEY=… TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… node src/alertas-directo.mjs [enviados.json]
import fs from 'node:fs';

const RESTO1T = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
  .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01, .01];
export const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(fc|cf|sc|ac|afc|club|cd|ud|sd|se|fk|sk|nk|sv|vv|bk|if|ik|cs|cfr|fsv|tsv|vfb|vfl|sg|tsg|bsc|osk)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export const internacional = (L) => /world|europe|international/i.test(L.pais) || /cup|copa|pokal|puchar|coupe|beker|coppa|taca|super ?cup|supercopa|supercoppa|supertaca|friendl|champions(?!hip)|europa|conference|libertadores|sudamericana/i.test(L.nombre);
// Palabras que no distinguen a un club (no bastan para dar por bueno un parecido)
const GENERICAS = new Set('hapoel maccabi beitar bnei ironi real atletico athletic sporting dinamo dynamo union united city town rovers wanderers olympique olympic racing deportivo inter red star sport sports academy saint san santa sao'.split(' '));
const ALIAS = { utd: 'united', munchen: 'munich', muenchen: 'munich', koln: 'cologne', bsc: '', osk: '', of: '', the: '', de: '', del: '', la: '', 1: '', calcio: '', spor: '', kulubu: '' };
const fichas = (x) => x.split(' ').map((w) => (w in ALIAS ? ALIAS[w] : w)).filter((w) => w && !/^\d+$/.test(w));
const tapa = (a, b) => a === b || (a.length <= 2 && b.startsWith(a)) || (b.length <= 2 && a.startsWith(b)) || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));
// Parecido por palabras: todas las palabras de un nombre están en el otro (admite iniciales «U.», «Sf.») y comparten
// al menos una palabra distintiva de 4+ letras. Devuelve cuántas palabras coinciden (0 = no se parecen).
export function parecido(q, nn) {
  const A = fichas(q), Bn = fichas(nn); if (!A.length || !Bn.length) return 0;
  const cubre = (X, Y) => X.every((x) => Y.some((y) => tapa(x, y)));
  if (!cubre(Bn, A)) return 0;   // todas las palabras del nombre de la biblioteca deben estar en el del directo
  const comunes = A.filter((x) => Bn.some((y) => tapa(x, y)));
  return comunes.some((w) => w.length >= 4 && !GENERICAS.has(w)) ? comunes.length : 0;
}
const filial = (x) => /\b(ii|iii|u19|u21|u23|reserves?|youth|women|w)\b| b$/.test(x);   // «Betis B» es filial; «B. Mönchengladbach» no

export function cargarBiblioteca(file) {
  const FC = JSON.parse(fs.readFileSync(file, 'utf8'));
  const idx0 = new Map();
  FC.partidos.forEach((p, i) => { for (const t of [p[2], p[3]]) { if (!idx0.has(t)) idx0.set(t, []); idx0.get(t).push(i); } });
  // Un mismo club en varias ligas de su país (ascensos/descensos) = un solo historial.
  const grupos = new Map(), grupoDe = new Map();
  FC.equipos.forEach(([n, l], i) => { const L = FC.ligas[l]; if (internacional(L)) return; const k = `${norm(L.pais)}|${norm(n)}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(i); grupoDe.set(i, k); });
  const idx = new Map();
  FC.equipos.forEach((_, i) => { const k = grupoDe.get(i); const miembros = k ? grupos.get(k) : [i]; idx.set(i, [...new Set(miembros.flatMap((m) => idx0.get(m) || []))]); });
  // liga actual de cada equipo = la de su partido más reciente (doméstico)
  const ligaActual = new Map();
  FC.equipos.forEach((_, i) => { let best = null; for (const j of idx.get(i)) { const p = FC.partidos[j]; if (!internacional(FC.ligas[p[0]]) && (!best || p[1] > best[1])) best = p; } ligaActual.set(i, best ? best[0] : FC.equipos[i][1]); });
  return { FC, idx, nombres: FC.equipos.map(([n]) => norm(n)), ligaActual };
}
export function buscarEquipo(B, nombre, pais) {
  const q = norm(nombre); if (q.length < 3) return null;
  const P = pais ? norm(pais) : null;
  const elegir = (soloPais) => {
    let best = null, bs = 0;
    B.FC.equipos.forEach(([, l], i) => {
      const nn = B.nombres[i]; if (nn.length < 3 || filial(nn) !== filial(q)) return;
      const Lg = B.FC.ligas[l];
      if (soloPais && norm(Lg.pais) !== P) return;
      let sc = nn === q ? 10 : nn.startsWith(q) || q.startsWith(nn) ? 5 : (nn.length >= 4 && q.includes(nn)) || nn.includes(q) ? 2 : 0;   // el nombre exacto manda siempre
      if (!sc && soloPais) { const t = parecido(q, nn); if (t) sc = 3 + t / 10; }   // «Bayern München» = «Bayern Munich», «Sepsi OSK Sfântu Gheorghe» = «Sepsi Sf. Gheorghe»
      if (!sc) return;
      if (Lg.pctGol1T != null || Object.keys(Lg.curva || {}).length) sc += 1.5;   // ligas con datos de 1ª parte
      if (internacional(Lg)) sc = Math.max(1, sc - 7.5);   // copas e internacionales nunca por delante de su liga («Go Ahead Eagles» de copa → «G.A. Eagles» de Eredivisie)
      if (sc > bs || (sc === bs && (B.idx.get(i) || []).length > (B.idx.get(best) || []).length)) { bs = sc; best = i; }
    });
    return bs >= 1 ? best : null;
  };
  // Con país conocido, solo equipos de ese país; sin país (o si no hay ninguno), en todo el mundo con más exigencia.
  const conocido = P && B.FC.ligas.some((L) => norm(L.pais) === P);
  if (conocido && !/world|europe|international/.test(P)) { const r = elegir(true); if (r != null) return r; }
  const r = elegir(false);
  if (r == null) return null;
  if (P && !/world|europe|international/.test(P)) return B.nombres[r] === q ? r : null;   // fuera de su país (o país desconocido): solo nombre exacto
  return B.nombres[r] === q || B.nombres[r].startsWith(q) || q.startsWith(B.nombres[r]) ? r : null;
}
const conHT = (p) => p[4] != null, g1 = (p) => p[4] + p[5];
function cero(p, m) { if (p[8] == null) return null; const mins = p[8] ? p[8].split(',').map(Number) : []; return !mins.slice(0, g1(p)).some((x) => x < m); }
function ficha(B, t, m) {
  const P = (B.idx.get(t) || []).map((i) => B.FC.partidos[i]).filter(conHT).sort((a, b) => b[1] - a[1]);
  if (!P.length) return null;
  const s0 = P.filter((p) => cero(p, m)), ult = P.slice(0, 10);
  return { n: P.length, con: P.filter((p) => g1(p) > 0).length, conU: ult.filter((p) => g1(p) > 0).length, nu: ult.length, s0: s0.length, s0g: s0.filter((p) => g1(p) > 0).length };
}
export function probabilidad(B, a, b, m) {
  const fs_ = [a, b].map((t) => ficha(B, t, m)).filter(Boolean); if (fs_.length < 2) return null;
  // Amistosos y copas: los dos equipos pueden ser de ligas distintas -> se usa la media de sus dos ligas.
  const LL = [...new Set([B.ligaActual.get(a), B.ligaActual.get(b)])].map((i) => B.FC.ligas[i]);
  const rates = LL.map((L) => { const ks = Object.keys(L.curva || {}); if (!ks.length) return null; const c = L.curva[m] || L.curva[ks.reduce((x, y) => Math.abs(y - m) < Math.abs(x - m) ? y : x)]; return c[1] / c[0]; }).filter((x) => x != null);
  if (!rates.length) return null;
  const liga = rates.reduce((x, y) => x + y, 0) / rates.length;
  const g1s = LL.map((L) => (L.pctGol1T != null ? L.pctGol1T / 100 : null)).filter((x) => x != null);
  const L = LL[0];
  const n0 = fs_.reduce((s, f) => s + f.s0, 0), eq = n0 ? fs_.reduce((s, f) => s + f.s0g, 0) / n0 : liga;
  const todo = fs_.reduce((s, f) => s + f.con / f.n, 0) / 2, racha = fs_.reduce((s, f) => s + f.conU / f.nu, 0) / 2;
  const prob = liga + 0.7 * (eq - liga) * Math.min(1, n0 / 40) + 0.2 * (racha - todo);
  const ligaG1 = g1s.length ? g1s.reduce((x, y) => x + y, 0) / g1s.length : null;
  return { prob, ligaP: liga, eq, n0, racha, todo, ligaG1, ligaApta: ligaG1 != null && ligaG1 >= 0.74, liga_nombre: LL.map((x) => `${x.pais} - ${x.nombre}`).join(' / ') };
}
export function candidatos(B, fixtures) {
  const out = [];
  for (const f of fixtures) {
    const m = f.fixture?.status?.elapsed, st = f.fixture?.status?.short;
    if (st !== '1H' || !(m >= 6 && m <= 20) || f.goals?.home !== 0 || f.goals?.away !== 0) continue;
    const pais = f.league?.country;
    const intl = /world|europe|international/i.test(pais || '');
    const a = buscarEquipo(B, f.teams?.home?.name, intl ? null : pais), b = buscarEquipo(B, f.teams?.away?.name, intl ? null : pais);
    if (a == null || b == null) continue;
    const amistoso = /friendl|amistos|cup|copa|pokal|coupe|beker|trophy|shield/i.test(f.league?.name || '');
    if (B.ligaActual.get(a) !== B.ligaActual.get(b) && !amistoso) continue;   // en liga, los dos deben ser de esa liga
    const r = probabilidad(B, a, b, Math.max(10, Math.min(20, m)));
    if (!r || r.prob < 0.66 || !r.ligaApta) continue;
    out.push({ id: f.fixture.id, minuto: m, liga: `${pais} - ${f.league?.name}`, local: f.teams.home.name, visitante: f.teams.away.name, ...r });
  }
  return out.sort((x, y) => y.prob - x.prob);
}
// Diagnóstico: por qué entra o no entra cada partido en directo
export function diagnostico(B, fixtures) {
  return fixtures.map((f) => {
    const m = f.fixture?.status?.elapsed, st = f.fixture?.status?.short, gh = f.goals?.home, ga = f.goals?.away;
    const pais = f.league?.country, intl = /world|europe|international/i.test(pais || '');
    const tag = `${pais} - ${f.league?.name} · ${f.teams?.home?.name} - ${f.teams?.away?.name} · ${st} ${m}' ${gh}-${ga}`;
    const a = buscarEquipo(B, f.teams?.home?.name, intl ? null : pais), b = buscarEquipo(B, f.teams?.away?.name, intl ? null : pais);
    const nom = (i) => i == null ? 'NO ENCONTRADO' : `${B.FC.equipos[i][0]} (${B.FC.ligas[B.ligaActual.get(i)]?.nombre ?? ''})`;
    const base = `${tag} | biblioteca: ${nom(a)} / ${nom(b)}`;
    if (a == null || b == null) return `${base} → fuera: equipo no está en la biblioteca`;
    const r = probabilidad(B, a, b, Math.max(10, Math.min(20, m || 12)));
    const pr = r ? ` · prob ${Math.round(r.prob * 100)} % · liga ${Math.round((r.ligaP || 0) * 100)} %${r.ligaApta ? ' (apta)' : ' (no apta)'}` : ' · sin datos';
    if (st !== '1H') return `${base}${pr} → fuera: no está en la 1ª parte`;
    if (gh !== 0 || ga !== 0) return `${base}${pr} → fuera: ya hay gol`;
    if (!(m >= 6 && m <= 20)) return `${base}${pr} → fuera: minuto ${m} (el método es del 6 al 20)`;
    if (!r || r.prob < 0.66) return `${base}${pr} → fuera: probabilidad menor del 66 %`;
    if (!r.ligaApta) return `${base}${pr} → fuera: liga no apta`;
    return `${base}${pr} → CANDIDATO`;
  });
}
const pct = (x) => `${Math.round(x * 100)} %`;
export function mensaje(c, remates, cuota) {
  const linea = cuota?.real ? `💰 Cuota en directo <b>${cuota.valor.toFixed(2)}</b> (≥ 1.50) → <b>ENTRA YA</b>`
    : cuota ? `💰 Cuota estimada ≈ <b>${cuota.valor.toFixed(2)}</b> a este minuto → <b>ENTRA</b> si Bet365 paga ≥ 1.50`
    : null;
  return `⚽ <b>GOL 1ª PARTE · ${cuota ? 'ENTRA YA' : 'método probado'}</b>\n${c.liga}\n<b>${c.local} – ${c.visitante}</b> · min ${c.minuto} · 0-0\n` +
    `Probabilidad ${pct(c.prob)} (liga ${pct(c.ligaP)} · estos equipos ${pct(c.eq)} en ${c.n0} partidos · racha ${pct(c.racha)})\n` +
    (remates ? `Remates ${remates.total} (${remates.puerta} a puerta)${remates.total >= 5 ? ' ✅' : ''}\n` : '') +
    (linea ? `${linea}\n👉 Bet365 «1ª mitad – Más de 0.5». Si ya no va 0-0 o paga menos de 1.50, no entres.`
      : `👉 Entra en Bet365 «1ª mitad – Más de 0.5» si paga <b>≥ 1.50</b>. Por debajo de 1.50 no entres: a la larga no deja beneficio.`);
}
// Cuota estimada (con 0-0) en el minuto m, partiendo de la probabilidad del método calculada en el minuto m0.
// El mercado va ~3 puntos por debajo del método y Bet365 cobra ~6 % de margen.
export function cuotaEstimada(prob, m0, m) {
  const r0 = RESTO1T[Math.min(46, m0)] || 0.01, r = RESTO1T[Math.min(46, m)] || 0.01;
  const lam = -Math.log(1 - Math.min(0.97, Math.max(0.05, prob - 0.03))) * r / r0;
  return 1 / ((1 - Math.exp(-lam)) * 1.06);
}
// Busca en /odds/live la cuota de «Más de 0.5 goles en la 1ª parte» de un partido.
export function cuotaMas05Primera(item) {
  for (const mk of item?.odds || []) {
    if (!/1st half|first half|1st-half|\(1st\)/i.test(mk.name || '') || !/over|under|goals|total/i.test(mk.name || '')) continue;
    for (const v of mk.values || []) {
      const h = String(v.handicap ?? '').trim(), val = String(v.value || '');
      if (/^over/i.test(val) && (h === '0.5' || /0\.5/.test(val)) && !v.suspended) { const o = Number(v.odd); if (o > 1) return o; }
    }
  }
  return null;
}
async function main() {
  const key = (process.env.API_FOOTBALL_KEY || '').trim();
  // Tolera claves pegadas con espacios, saltos de línea o texto delante («TOKEN = ...», «Id: ...»)
  const tok = ((process.env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0];
  const chat = ((process.env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0];
  // Diagnóstico sin mostrar valores: solo la forma de cada secreto
  const forma = (v) => v == null || v === '' ? 'vacío' : `${v.length} caracteres, ${v.includes(':') ? 'con' : 'sin'} «:», ${(v.match(/\d/g) || []).length} cifras, ${/\s/.test(v) ? 'con espacios' : 'sin espacios'}, ${/^https?:|t\.me/i.test(v) ? 'parece un enlace' : /^@/.test(v) ? 'parece un @usuario' : /^-?\d+$/.test(v.trim()) ? 'solo números' : 'texto'}`;
  if (process.env.PRUEBA === '1') {
    const v = process.env.DIAG_TOKEN_NUEVO || '', sinEsp = v.replace(/\s+/g, '');
    const raros = [...sinEsp].map((ch, i) => /[A-Za-z0-9_:-]/.test(ch) ? null : `posición ${i}: U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).filter(Boolean);
    const espacios = [...v].map((ch, i) => /\s/.test(ch) ? `${i}(U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})` : null).filter(Boolean);
    const m = sinEsp.match(/\d{6,}:[A-Za-z0-9_-]{20,}/);
    console.log(`token: ${v.length} caracteres, sin espacios ${sinEsp.length}; espacios en ${espacios.join(', ') || 'ninguno'}; caracteres raros: ${raros.join(', ') || 'ninguno'}; parte usada ${m ? m[0].length : 0} caracteres; parte numérica ${(sinEsp.split(':')[0] || '').length} cifras y parte de letras ${(sinEsp.split(':')[1] || '').length}`);
  }
  if (process.env.PRUEBA === '1') console.log(`BETPRO_ALERT_BOT_TOKEN: ${forma(process.env.DIAG_TOKEN_NUEVO)} · TELEGRAM_BOT_TOKEN (antiguo): ${forma(process.env.DIAG_TOKEN_VIEJO)}`);
  console.log(`claves: API ${key ? 'sí' : 'NO'} · token ${tok ? 'con formato válido' : (process.env.TELEGRAM_BOT_TOKEN ? 'SIN formato válido (debe ser números:letras)' : 'NO')} · chat id ${chat ? 'sí' : (process.env.TELEGRAM_CHAT_ID ? 'SIN formato válido (solo números)' : 'NO')}`);
  if (!key) { console.log('Falta API_FOOTBALL_KEY'); process.exitCode = 1; return; }
  const fileSent = process.argv[2] || 'enviados.json';
  let enviados = {}; try { enviados = JSON.parse(fs.readFileSync(fileSent, 'utf8')); } catch {}
  const get = async (path) => {
    const r = await fetch(`https://v3.football.api-sports.io${path}`, { headers: { 'x-apisports-key': key } });
    const rest = r.headers.get('x-ratelimit-requests-remaining'); if (rest != null) console.log(`API-Football: quedan ${rest} consultas hoy (${path.split('?')[0]})`);
    const j = await r.json(); if (j.errors && Object.keys(j.errors).length) throw new Error(JSON.stringify(j.errors)); return j.response || [];
  };
  const B = cargarBiblioteca(new URL('../analizador/fc.json', import.meta.url));
  const enviar = async (txt) => {
    if (!tok || !chat) { console.log('Falta TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID: no se envía'); return false; }
    const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: txt, parse_mode: 'HTML', disable_web_page_preview: true }) });
    const j = await r.json().catch(() => ({}));
    console.log(j.ok ? 'Telegram: enviado' : `Telegram: ERROR ${j.error_code || r.status} ${j.description || ''}`);
    return !!j.ok;
  };
  const live = await get('/fixtures?live=all');
  const cs = candidatos(B, live).filter((c) => !enviados[c.id] && !enviados._vigila?.[c.id]);
  console.log(`en directo ${live.length} · candidatos ${cs.length}`);
  if (process.env.DIAG === '1') for (const l of diagnostico(B, live)) console.log('· ' + l);
  if (process.env.PRUEBA === '1') {
    const ok = await enviar(`✅ <b>Avisos BetPro conectados</b>\nAPI-Football responde: ${live.length} partidos en directo ahora mismo, ${cs.length} cumplen el método.\nSe revisa el directo cada 10 minutos (10:00-23:45). Cuando un partido cumple el método lo vigilo y te escribo «ENTRA YA» en cuanto la cuota llega a 1.50.`);
    if (!ok) process.exitCode = 1;
  }
  // Vigilancia: el partido que cumple el método NO se avisa todavía; se espera a que la cuota llegue a 1.50.
  // La cuota de «más de 0.5 en la 1ª parte» solo sube mientras sigue 0-0, así que cualquier revisión posterior la pilla.
  const vig = enviados._vigila || (enviados._vigila = {});
  for (const c of cs) if (!vig[c.id]) { vig[c.id] = { ...c, m0: Math.max(10, Math.min(20, c.minuto)), desde: Date.now() }; console.log(`VIGILANDO ${c.local} – ${c.visitante} (min ${c.minuto}, ${pct(c.prob)}): espero a la cuota 1.50`); }
  const porId = new Map(live.map((f) => [f.fixture?.id, f]));
  const activos = [];
  for (const [id, v] of Object.entries(vig)) {
    const f = porId.get(Number(id)) || porId.get(id);
    const m = f?.fixture?.status?.elapsed, st = f?.fixture?.status?.short;
    if (!f || st !== '1H' || f.goals?.home !== 0 || f.goals?.away !== 0 || m > 40 || enviados[id]) {
      console.log(`fin vigilancia ${v.local} – ${v.visitante}: ${!f ? 'ya no está en directo' : st !== '1H' ? st : m > 40 ? 'minuto ' + m : enviados[id] ? 'ya avisado' : 'gol ' + f.goals?.home + '-' + f.goals?.away}`);
      delete vig[id]; continue;
    }
    activos.push({ ...v, minuto: m });
  }
  let cuotas = null;
  if (activos.length) try {
    cuotas = new Map((await get('/odds/live')).map((o) => [o.fixture?.id, o]));
  } catch (e) { console.log('sin cuotas en directo:', e.message); }
  let n = 0;
  for (const a of activos) {
    const item = cuotas?.get(Number(a.id)) || cuotas?.get(a.id);
    const real = cuotaMas05Primera(item);
    if (item && real == null && (process.env.DIAG === '1' || !enviados._mercados)) { console.log(`mercados en directo de ${a.local}: ${(item.odds || []).map((o) => o.name).join(' | ')}`); enviados._mercados = 1; }
    const est = cuotaEstimada(a.prob, a.m0, a.minuto);
    const cuota = real != null ? { real: true, valor: real } : { real: false, valor: est };
    console.log(`${a.local} – ${a.visitante} min ${a.minuto}: cuota ${real != null ? 'real ' + real : 'estimada ' + est.toFixed(2)}`);
    if (cuota.valor < 1.5) continue;
    let rem = null;
    if (n++ === 0) try { const st = await get(`/fixtures/statistics?fixture=${a.id}`); const v = (k) => st.reduce((s, t) => s + (Number((t.statistics || []).find((x) => x.type === k)?.value) || 0), 0); rem = { total: v('Total Shots'), puerta: v('Shots on Goal') }; } catch (e) { console.log('sin estadísticas', e.message); }
    const txt = mensaje(a, rem, cuota); console.log(txt.replace(/<[^>]+>/g, ''));
    // Modo registro: el comité no encontró ventaja en el gol en la 1ª parte; se apunta pero no se avisa
    if (process.env.SOLO_REGISTRO === '1') console.log('(modo registro: no se envía)'); else await enviar(txt);
    enviados[a.id] = Date.now(); delete vig[a.id];
  }
  const limite = Date.now() - 6 * 3600_000; for (const k of Object.keys(enviados)) if (typeof enviados[k] === 'number' && k !== '_mercados' && enviados[k] < limite) delete enviados[k];
  for (const [k, v] of Object.entries(vig)) if (v.desde < limite) delete vig[k];
  fs.writeFileSync(fileSent, JSON.stringify(enviados));
}
if (process.argv[1] && process.argv[1].endsWith('alertas-directo.mjs')) main().catch((e) => {
  // API-Football suspendida: este flujo está en modo registro (sin avisos), así que no es un fallo que deba alarmar
  if (/suspend/i.test(e.message) && process.env.SOLO_REGISTRO === '1') { console.log('API-Football suspendida: registro en pausa (los avisos van por ESPN en directo-futbol.yml)'); return; }
  console.error(e.message); process.exitCode = 1;
});
