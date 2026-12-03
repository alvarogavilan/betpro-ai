#!/usr/bin/env node
// Avisos en directo de la 1ª parte (método del comité: 2 goles hacia el minuto 18-25 → «1ª parte Más de 2,5»).
// Solo usa marcadores gratis de ESPN; la cuota la comprueba el usuario en Bet365 con la cuota mínima del aviso.
// Uso: node src/directo-espn.mjs enviados.json   (env DURACION_MIN, INTERVALO_S, BANCA, TELEGRAM_*)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { partidosFutbolEnJuego, GOLEADORAS } from './espn.mjs';
import { DIRECTO_1T, stakeDirecto, eur } from './plan.mjs';
import { fichaDirecto } from './ficha.mjs';

const c2 = (x) => x.toFixed(2).replace('.', ',');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Cuota mínima para el minuto (interpolada en la tabla; fuera de 17-26 no hay aviso). */
export function cuotaMinima(min, goleadora) {
  const T = DIRECTO_1T, col = goleadora ? 'goleadora' : 'normal';
  if (!(min >= 17 && min <= 26)) return null;
  if (min <= T[0].minuto) return T[0][col];
  for (let i = 1; i < T.length; i++) if (min <= T[i].minuto) {
    const a = T[i - 1], b = T[i], f = (min - a.minuto) / (b.minuto - a.minuto);
    return Math.round((a[col] + f * (b[col] - a[col])) * 100) / 100;
  }
  return Math.round((T.at(-1)[col] + 0.07 * (min - T.at(-1).minuto)) * 100) / 100;
}
export function candidatos(partidos, enviados = {}) {
  return partidos.filter((p) => p.parte === 1 && p.gl + p.gv === 2 && cuotaMinima(p.minuto, GOLEADORAS.has(p.liga)) && !enviados[p.id]);
}
export function textoAviso(p, b) {
  const q = cuotaMinima(p.minuto, GOLEADORAS.has(p.liga));
  return `⚽ <b>DIRECTO 1ª PARTE</b> · ${esc(p.nombreLiga)} · min ${p.minuto}\n<b>${esc(p.local)} ${p.gl}-${p.gv} ${esc(p.visitante)}</b>\n` +
    `Bet365 → En directo → partido → <b>1ª parte – Goles: Más de 2,5</b>\n` +
    `Entra solo si paga <b>≥ ${c2(q)}</b> · Importe <b>${eur(stakeDirecto(b))}</b>\n` +
    `Si ya paga menos o el minuto pasa del 26, déjalo. Apunta la cuota que te den.` +
    fichaDirecto(p, q).map((x) => `\n🔎 ${x}`).join('');
}

async function main() {
  const file = process.argv[2] || 'enviados-directo.json';
  let env = {}; try { env = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const tok = ((process.env.TELEGRAM_BOT_TOKEN || '').replace(/\s+/g, '').match(/\d{6,}:[A-Za-z0-9_-]{20,}/) || [''])[0];
  const chat = ((process.env.TELEGRAM_CHAT_ID || '').replace(/\s+/g, '').match(/-?\d{5,}/) || [''])[0];
  const fin = Date.now() + 60000 * Number(process.env.DURACION_MIN || 1), paso = 1000 * Number(process.env.INTERVALO_S || 90);
  const b = Number(process.env.BANCA || 400);
  let vuelta = 0;
  do {
    vuelta++;
    const { partidos, errores } = await partidosFutbolEnJuego();
    const nuevos = candidatos(partidos, env);
    console.log(`${new Date().toISOString()} · en juego ${partidos.length} · avisos ${nuevos.length}${errores.length ? ` · ligas sin datos ${errores.length}` : ''}`);
    if (vuelta === 1 && errores.length) console.log(errores.slice(0, 5).join('\n'));
    if (process.env.MUESTRA === '1') for (const p of partidos.slice(0, 15)) console.log(`  ${p.nombreLiga}: ${p.local} ${p.gl}-${p.gv} ${p.visitante} · parte ${p.parte} · min ${p.minuto}`);
    for (const p of nuevos) {
      const t = textoAviso(p, b); console.log(t.replace(/<[^>]+>/g, ''));
      if (tok && chat && process.env.SIN_TELEGRAM !== '1') {
        const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: t, parse_mode: 'HTML' }) });
        console.log((await r.json().catch(() => ({}))).ok ? 'Telegram: enviado' : 'Telegram: ERROR');
      }
      env[p.id] = Date.now();
    }
    for (const [k, v] of Object.entries(env)) if (Date.now() - v > 2 * 86400000) delete env[k];
    fs.writeFileSync(file, JSON.stringify(env));
    if (Date.now() + paso >= fin) break;
    await new Promise((r) => setTimeout(r, paso));
  } while (true);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
