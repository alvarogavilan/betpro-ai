// Libro de picks (rama registro-picks) → documento para la base de datos de la app (libro/actual).
// Uso: node scripts/comite/app/sync_db.mjs <clon de registro-picks> <salida.json>
import fs from 'node:fs';
import { libroApp, leer } from '../../../radar-betfair/src/registro.mjs';
import { fileURLToPath } from 'node:url';
import { desdeGit } from './tenis_lista.mjs';
const [, , dir, out] = process.argv;
const doc = { actualizado: new Date().toISOString(), picks: libroApp(leer(dir)).filter((p) => !p.papel) }; // los de papel (laboratorio) no van a la app: el Diario ya los ignora y no caben en el documento
try { doc.tenis = desdeGit(fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')); } catch (e) { doc.tenis = []; console.log(`tenis: ${e.message.slice(0, 160)}`); }   // partidos para mirar en Bet365 (garantía por abandono)
fs.writeFileSync(out, JSON.stringify(doc));
console.log(`${doc.picks.length} picks · ${doc.picks.filter((p) => p.estado === 'pendiente').length} pendientes · ${(JSON.stringify(doc).length / 1024).toFixed(1)} KB · tenis ${doc.tenis.length}`);
