// Prueba de equivalencia: la búsqueda de equipos de la app (en un navegador real) debe dar lo mismo que la de los avisos.
// Uso: node test/equivalencia-app.cjs   (necesita Playwright; no forma parte de npm test por el navegador)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const { cargarBiblioteca, buscarEquipo, internacional } = await import(path.join(__dirname, '../src/alertas-directo.mjs'));
  const dir = path.join(__dirname, '../analizador'); const fcTxt = fs.readFileSync(path.join(dir, 'fc.json'), 'utf8');
  const B = cargarBiblioteca(path.join(dir, 'fc.json')); const FC = B.FC;
  const ES = { Poland: 'Polonia', Hungary: 'Hungría', England: 'Inglaterra', Scotland: 'Escocia', Wales: 'Gales', Ireland: 'Irlanda', Spain: 'España', Italy: 'Italia', Germany: 'Alemania', France: 'Francia', Netherlands: 'Países Bajos', Belgium: 'Bélgica', Switzerland: 'Suiza', 'Czech Republic': 'República Checa', Slovakia: 'Eslovaquia', Slovenia: 'Eslovenia', Croatia: 'Croacia', Romania: 'Rumanía', Greece: 'Grecia', Turkey: 'Turquía', Cyprus: 'Chipre', Denmark: 'Dinamarca', Sweden: 'Suecia', Norway: 'Noruega', Finland: 'Finlandia', Iceland: 'Islandia', Latvia: 'Letonia', Lithuania: 'Lituania', Russia: 'Rusia', Brazil: 'Brasil', Mexico: 'México', USA: 'EE.UU.', Japan: 'Japón', 'South Korea': 'Corea del Sur', 'Saudi Arabia': 'Arabia Saudí', Egypt: 'Egipto', Morocco: 'Marruecos', Algeria: 'Argelia', Thailand: 'Tailandia' };
  const usos = new Map(); FC.partidos.forEach((p) => { for (const t of [p[2], p[3]]) usos.set(t, (usos.get(t) || 0) + 1); });
  const muestra = []; FC.equipos.forEach(([n, l], i) => { const L = FC.ligas[l]; if (!internacional(L) && (usos.get(i) || 0) >= 15) muestra.push([n, L.pais, ES[L.pais] || L.pais, i]); });
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.addInitScript((d) => { const o = window.fetch; window.fetch = (u, ...a) => String(u).endsWith('fc.json') ? Promise.resolve(new Response(d)) : o(u, ...a).catch(() => new Response('', { status: 404 })); }, fcTxt);
  await pg.goto('file://' + path.join(dir, 'analizador.html')); await pg.waitForFunction(() => window.__betpro && window.__betpro.listo(), null, { timeout: 60000 });
  const app = await pg.evaluate((m) => m.map(([n, , es]) => window.__betpro.fcBuscar(n, `${es} - Liga`)), muestra);
  await b.close();
  const mismoClub = (x, y) => x === y || (x != null && y != null && B.idx.get(x).length === B.idx.get(y).length && B.idx.get(x)[0] === B.idx.get(y)[0]);
  let iguales = 0, correctos = 0; const dif = [];
  muestra.forEach(([n, pais, , i], k) => { const node = buscarEquipo(B, n, pais); if (mismoClub(node, app[k])) iguales++; else dif.push(`${n} (${pais}): avisos→${node == null ? '—' : FC.equipos[node][0]} · app→${app[k] == null ? '—' : FC.equipos[app[k]][0]}`); if (mismoClub(app[k], i)) correctos++; });
  console.log(`equipos ${muestra.length} · app = avisos ${iguales} · app correcta ${correctos} (${(100 * correctos / muestra.length).toFixed(2)} %)`); console.log(dif.slice(0, 20).join('\n'));
  process.exitCode = iguales === muestra.length && correctos / muestra.length > 0.998 ? 0 : 1;
})();
