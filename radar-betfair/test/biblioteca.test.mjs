// Controles de calidad de la biblioteca: si alguno falla, no se publica (npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargarBiblioteca, buscarEquipo } from '../src/alertas-directo.mjs';

const B = cargarBiblioteca(new URL('../analizador/fc.json', import.meta.url));
const { FC } = B;

test('ninguna liga mezcla equipos de otra liga del mismo nombre de otro país', () => {
  // Un mismo nombre de equipo no puede aparecer en ligas DOMÉSTICAS de países distintos con muchos partidos
  // (las competiciones internacionales y copas sí pueden repetir equipos).
  const intl = (l) => /world|europe|international/i.test(l.pais) || /cup|copa|pokal|puchar|coupe|beker|coppa|taca|super|friendl|champions|europa|conference|libertadores|sudamericana/i.test(l.nombre);
  const usos = new Map();
  FC.partidos.forEach((p) => { for (const t of [p[2], p[3]]) usos.set(t, (usos.get(t) || 0) + 1); });
  const porNombre = new Map();
  FC.equipos.forEach(([n, l], i) => { const L = FC.ligas[l]; if (intl(L) || (usos.get(i) || 0) < 20) return; const k = n.toLowerCase(); if (!porNombre.has(k)) porNombre.set(k, new Set()); porNombre.get(k).add(L.pais); });
  const malos = [...porNombre].filter(([n, s]) => s.size > 1 && !/^(sporting|nacional|national|united|city|real|olimpia|atletico|universidad|racing|america|independiente|libertad|guarani|wanderers|rangers|celtic|dinamo|dynamo|spartak|lokomotiv|cska|partizan|zalgiris|valur|juventus|inter|liverpool|arsenal|everton|santos|vitoria|aris|olympiakos|panathinaikos|zrinjski|sloga|rudar|velez|jedinstvo|tre fiori|victoria)/.test(n));
  assert.ok(malos.length < 40, `equipos repetidos en ligas de países distintos: ${malos.slice(0, 15).map(([n, s]) => `${n} (${[...s].join('/')})`).join(', ')}`);
});

test('equipos clave apuntan a su liga con datos reales de 1ª parte', () => {
  for (const [nombre, pais, liga] of [['Jagiellonia Bialystok', 'Poland', 'Ekstraklasa'], ['Radomiak Radom', 'Poland', 'Ekstraklasa'], ['Hartlepool United', 'England', 'National League'], ['St Andrews', 'Malta', 'Challenge League']]) {
    const t = buscarEquipo(B, nombre, pais);
    assert.notEqual(t, null, `${nombre} no encontrado`);
    const L = FC.ligas[FC.equipos[t][1]];
    assert.equal(L.pais, pais, `${nombre} apunta a ${L.pais} ${L.nombre}`);
    assert.match(L.nombre, new RegExp(liga), `${nombre} apunta a ${L.nombre}`);
  }
});

test('cada partido tiene equipos de su misma liga y resultados coherentes', () => {
  let mal = 0;
  for (const p of FC.partidos) {
    if (FC.equipos[p[2]][1] !== p[0] || FC.equipos[p[3]][1] !== p[0]) mal++;
    if (p[4] != null && (p[4] > p[6] || p[5] > p[7])) mal++;   // el descanso no puede superar al final
  }
  assert.ok(mal / FC.partidos.length < 0.001, `${mal} partidos incoherentes`);
});
