#!/usr/bin/env node
// Aviso por Telegram cuando un proceso de GitHub falla (paso «if: failure()» de los workflows).
import { enviarTelegram } from './envio.mjs';
const que = process.argv[2] || 'un aviso', run = process.env.GITHUB_RUN_ID ? ` (ejecución ${process.env.GITHUB_RUN_ID})` : '';
const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(new Date());
const ok = await enviarTelegram(`⚠️ <b>Fallo en ${que}</b> a las ${hora}${run}. Lo reviso y lo relanzo. Mientras, no des por hecho que no hay apuestas: si falta el resumen, espera mi aviso.`);
if (!ok) process.exitCode = 1;
