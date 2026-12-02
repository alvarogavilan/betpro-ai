// Picks GRATIS sin ninguna API: empate en Bet365 a cuota de apertura cuando el modelo del comité prevé que el precio
// justo de cierre lo hará valer (valor = cuota B365 × p(cierre previsto) − 1 ≥ 0). Fuente: ficheros públicos de
// football-data.co.uk (fixtures.csv con las cuotas de los próximos partidos + CSV de temporadas para Elo y forma).
// Prueba a ciegas 2024-26: 425 apuestas, +12,6 % (no significativo), CLV +2,5 % (z 7,8). Se manda en modo PRUEBA.
// Uso: TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… node src/picks-gratis.mjs <dir_historial_csv> [estado.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, construirEstado, seleccionarPicks } from './gratis/modelo-empates.mjs';

const NOMBRE = { E0: 'Premier', E1: 'Championship', E2: 'League One', E3: 'League Two', EC: 'National League', SC0: 'Escocia 1', SC1: 'Escocia 2',
  SC2: 'Escocia 3', SC3: 'Escocia 4', D1: 'Bundesliga', D2: '2. Bundesliga', I1: 'Serie A', I2: 'Serie B', SP1: 'LaLiga', SP2: 'LaLiga 2', F1: 'Ligue 1',
  F2: 'Ligue 2', N1: 'Eredivisie', B1: 'Bélgica', P1: 'Portugal', T1: 'Turquía', G1: 'Grecia' };

export function mensajePick(p) {
  return `🎯 <b>EMPATE (picks gratis)</b> · <i>prueba</i>\n${NOMBRE[p.liga] || p.liga} · ${p.fecha} ${p.hora} (hora UK)\n<b>${p.local} – ${p.visitante}</b>\n` +
    `Bet365 empate <b>${p.cuota.toFixed(2)}</b> · entra si sigue ≥ <b>${p.cuotaMinima.toFixed(2)}</b> · valor ${(100 * p.valor).toFixed(1)} %\n` +
    `El modelo prevé que el empate bajará antes del partido: apuesta cuanto antes.`;
}
export function nuevos(picks, enviados) { return picks.filter((p) => !enviados[`${p.fecha}|${p.local}|${p.visitante}`]); }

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
  const nv = nuevos(picks, st.enviados);
  console.log(`fixtures ${fixtures.length} · historial ${hist.length} · picks ${picks.length} · nuevos ${nv.length}`);
  for (const p of nv) {
    const txt = mensajePick(p); console.log(txt.replace(/<[^>]+>/g, ''));
    if (tok && chat) {
      const t = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: txt, parse_mode: 'HTML' }) });
      console.log((await t.json().catch(() => ({}))).ok ? 'Telegram: enviado' : 'Telegram: ERROR');
    }
    st.enviados[`${p.fecha}|${p.local}|${p.visitante}`] = Date.now();
  }
  for (const [k, v] of Object.entries(st.enviados)) if (Date.now() - v > 20 * 86400_000) delete st.enviados[k];
  fs.writeFileSync(file, JSON.stringify(st));
}
if (process.argv[1] && process.argv[1].endsWith('picks-gratis.mjs')) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
