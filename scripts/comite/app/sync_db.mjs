// Libro de picks (rama registro-picks) → documento para la base de datos de la app (libro/actual).
// Uso: node scripts/comite/app/sync_db.mjs <clon de registro-picks> <salida.json>
import fs from 'node:fs';
import { libroApp, leer } from '../../../radar-betfair/src/registro.mjs';
const [, , dir, out] = process.argv;
const doc = { actualizado: new Date().toISOString(), picks: libroApp(leer(dir)) };
fs.writeFileSync(out, JSON.stringify(doc));
console.log(`${doc.picks.length} picks · ${doc.picks.filter((p) => p.estado === 'pendiente').length} pendientes · ${(JSON.stringify(doc).length / 1024).toFixed(1)} KB`);
