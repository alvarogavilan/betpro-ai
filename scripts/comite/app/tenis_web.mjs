// Lista de tenis del día para la versión web de la app. Uso: tenis_web.mjs <repositorio> <salida.json>
import fs from 'node:fs';
import { desdeGit } from './tenis_lista.mjs';
const [, , raiz, salida] = process.argv, xs = desdeGit(raiz);
fs.writeFileSync(salida, JSON.stringify(xs));
console.log(`tenis: ${xs.length}`);
