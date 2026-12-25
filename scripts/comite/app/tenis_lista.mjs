// Tenis, «garantía por abandono»: partidos ATP/WTA/Grand Slam de las próximas 26 h con la cuota mínima de Bet365 que haría falta.
// Precio de referencia: Smarkets (rama smarkets-apertura-registro, foto cada 3 h). Riesgo de retirada: ten-data de plan_app.html.
// Mismas cuentas que la calculadora de la app. Solo informa: no es un pick ni va a Telegram.
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
export const lim = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
export function cuenta(O, L, c, x, y, menor = false) {   // menor: sin garantía, Bet365 anula si se retira cualquiera (créditos = 0)
  const a = 1 / L, k = O / (L - c), cr = menor ? 0 : (O - 1) * .8, pw = a * (1 - .18 * (x + y)) - .82 * y, pl = (1 - a) * (1 - .18 * (x + y)) - .82 * x;
  return { cub: (pw + pl) * (-1 + k * (1 - c)) + .82 * y * (cr - k * (L - 1)) + .18 * y * cr + .82 * x * k * (1 - c), sin: O * pw + (1 + cr) * y + x - 1 };
}
export const minima = (L, c, x, y, q, menor = false) => { for (let n = 102; n < 1300; n++) if (cuenta(n / 100, L, c, x, y, menor)[q] >= .01) return n / 100; return null; };
/** Cuadro final individual: fuera Challenger, WTA 125, ITF, exhibiciones, dobles y previas. */
export const vale = (comp) => /^\/sport\/tennis\/(atp|wta|grand-slams?|australian-open|roland-garros|french-open|wimbledon|us-open|united-cup)[/-]/.test(comp || '') && !/125k?|doubles|qualif|challenger|next-gen|juniors?|legends|wheelchair/.test(comp);
/** Ligas menores individuales: Challenger, WTA 125, ITF y previas. */
export const esMenor = (comp) => /^\/sport\/tennis\//.test(comp || '') && !vale(comp) && /challenger|125k?|itf|qualif/.test(comp) && !/doubles|juniors?|wheelchair|exhibition|utr/.test(comp);
export function lista(fotos, riesgos, ahora = new Date(), { max = 15, tope = 1.01 } = {}) {
  const R = new Map(riesgos.map((r) => [lim(r[0]), r[1] / 1000])), ev = new Map();
  for (const d of fotos) if (d.dep === 'tennis_match' && (vale(d.comp) || esMenor(d.comp))) for (const m of d.merc || []) if (m.n === 'Match winner' && m.c?.length === 2) { const v = ev.get(d.ev); if (!v || v.t < d.t) ev.set(d.ev, { ...d, c: m.c }); }
  const out = [];
  for (const d of ev.values()) {
    const h = Date.parse(d.inicio) - ahora; if (h < 0 || h > 26 * 3600e3) continue;
    const q = d.c.map((x) => (x.back > 1 && x.lay > 1 ? (1 / x.back + 1 / x.lay) / 2 : null)); if (q.includes(null)) continue;
    const men = esMenor(d.comp), s = q[0] + q[1], r = d.c.map((x) => R.get(lim(x.n))); if (r.some((x) => x === undefined)) continue;
    [0, 1].forEach((i) => {
      const justa = s / q[i], L = justa * (men ? 1.03 : 1.02); if (d.c[i].lay / justa > 1.06 || justa > 6) return;   // en Betfair, en contra ≈ justa + 2 % (3 % en ligas menores), medido en Smarkets
      const mc = minima(L, .02, r[i], r[1 - i], 'cub', men), ms = minima(L, .02, r[i], r[1 - i], 'sin', men), m = mc ?? 99;
      if (m / justa <= tope) out.push({ inicio: d.inicio, juega: d.c[i].n, rival: d.c[1 - i].n, min: mc, minSin: ms, justa: Math.round(justa * 100) / 100, riesgo: r[i], menor: men, x: m / justa });
    });
  }
  return out.sort((a, b) => a.x - b.x).slice(0, max).map(({ x, ...r }) => r).sort((a, b) => a.inicio.localeCompare(b.inicio));
}
export function desdeGit(raiz, app = raiz + '/scripts/comite/app/plan_app.html', ahora = new Date()) {
  const rama = 'origin/smarkets-apertura-registro', g = (...a) => execFileSync('git', ['-C', raiz, ...a], { maxBuffer: 3e8 });
  const riesgos = JSON.parse(fs.readFileSync(app, 'utf8').match(/id="ten-data">(.*?)<\/script>/s)[1]);
  const fs_ = g('ls-tree', '-r', '--name-only', rama, 'fotos/').toString().split('\n').filter((f) => f.endsWith('.jsonl.gz')).slice(-16), fotos = [];
  for (const f of fs_) for (const l of gunzipSync(g('show', `${rama}:${f}`)).toString().split('\n')) if (l.includes('"dep":"tennis_match"')) { try { fotos.push(JSON.parse(l)); } catch {} }
  return lista(fotos, riesgos, ahora);
}
