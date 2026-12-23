#!/usr/bin/env node
// Parte del comité mensual a Telegram: lee la salida JSON de scripts/comite/futbol/comite_futbol.py y resume en pocas
// líneas cuántos partidos y reglas se han examinado, si alguna aprueba el examen ciego y cómo va la regla del empate
// (la base del método de empates que ya usamos). Si una regla nueva aprueba, NO se activa sola: se avisa para revisarla.
// Uso: node src/aviso-comite.mjs <salida.json> [sin-telegram]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { enviarTelegram } from './envio.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function textoComite(salida, fecha = new Date().toISOString().slice(0, 10)) {
  const L = salida.salida || [];
  const linea = (re) => L.find((l) => re.test(l)) || '';
  const partidos = linea(/^Partidos:/).replace(/^Partidos:\s*/, '');
  const reglas = (linea(/^Reglas probadas:/).match(/\d+/) || ['?'])[0];
  const iA = L.findIndex((l) => l.startsWith('APRUEBAN'));
  const aprueban = iA < 0 ? [] : L.slice(iA + 1).map((l) => l.trim()).filter((l) => l && !/^Ninguna/i.test(l));
  const empate = L.find((l) => /1X2 D valor vs Pinnacle ≥0\.00/.test(l)) || '';
  const ciegoEmp = empate.match(/ciego ([+-][\d.]+%) n=(\d+)/);
  const out = [`🧪 <b>COMITÉ MENSUAL DE FÚTBOL</b> · ${fecha}`, '',
    `Partidos examinados: ${esc(partidos)}`, `Reglas probadas a ciegas: ${reglas}`, ''];
  if (aprueban.length) {
    out.push(`⚠️ <b>${aprueban.length} regla(s) aprueban el examen ciego</b> (no se activan solas: hay que revisarlas antes):`);
    for (const a of aprueban.slice(0, 5)) out.push(`• ${esc(a)}`);
  } else out.push('✅ Ninguna regla nueva supera el examen: el plan sigue igual (viento NFL + directo + empates).');
  if (ciegoEmp) out.push('', `Regla del empate (Bet365 paga más que Pinnacle) en el examen ciego: ${ciegoEmp[1].replace('.', ',')} en ${ciegoEmp[2]} apuestas.`,
    Number.parseFloat(ciegoEmp[1]) < 0 ? '⚠️ Ha dejado de ganar en el examen ciego: vigilar el método de empates.' : 'Sigue en positivo: el método de empates se mantiene.');
  out.push('', 'No hace falta que hagas nada.');
  return out.join('\n');
}

async function main() {
  const f = process.argv[2]; const salida = JSON.parse(fs.readFileSync(f, 'utf8'));
  const t = textoComite(salida); console.log(t);
  if (process.argv[3] === 'sin-telegram') return;
  if (!(await enviarTelegram(t))) process.exitCode = 1;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
