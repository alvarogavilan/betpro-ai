// Cada aviso dice en qué casa se apuesta y si lo normal es que esté (caso Canisius–Marist, 1/01/2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRANDES, enCasaNcaab, dondeNcaab, dondeOtro } from '../src/donde.mjs';
import { preparar, texto, ficha } from '../src/ncaab-aviso.mjs';
import { SIN_SUBIR } from '../src/vigilante.mjs';
const eq = (id, loc, nom) => ({ id, loc, nom }), CAN = eq('2099', 'Canisius', 'Canisius Golden Griffins'), MAR = eq('2368', 'Marist', 'Marist Red Foxes'), KU = eq('2305', 'Kansas', 'Kansas Jayhawks');
test('dónde: partido pequeño → puede no estar; con un equipo de liga grande → lo normal es que esté', () => {
  assert.equal(GRANDES.size, 128); assert.equal(enCasaNcaab({ local: MAR, visitante: CAN }), 'duda'); assert.equal(enCasaNcaab({ local: KU, visitante: CAN }), 'si'); assert.equal(enCasaNcaab({}), 'duda');
  const a = dondeNcaab({ local: MAR, visitante: CAN }, 'X → Y', 1.57), b = dondeNcaab({ local: KU, visitante: CAN }, 'X → Y', 1.57);
  assert.match(a, /PUEDE QUE NO ESTÉ/); assert.match(a, /lupa <b>Marist<\/b> o <b>Canisius<\/b>/); assert.match(b, /LO NORMAL ES QUE ESTÉ/); assert.ok(!/undefined|NaN/.test(a + b));
  assert.match(dondeOtro('Béisbol → MLB', 1.43, true), /LO NORMAL/); assert.match(dondeOtro('Béisbol → NCAA', 1.43, false, 'no tiene todos'), /PUEDE QUE NO ESTÉ.*no tiene todos/);
});
test('dónde: el aviso de árbitros lo lleva puesto y la ficha lo guarda', () => {
  const p = { id: '401920284', t: 1798830196, min: 0.1, marcador: [0, 0], linea: 133.5, local: { ...MAR, pts: 0 }, visitante: { ...CAN, pts: 0 }, linea_pre: { total: 133.5 }, mercados: [] }, a = preparar(p), t = texto(a, 50, 5);
  assert.match(t, /DÓNDE APOSTAR/); assert.match(t, /PUEDE QUE NO ESTÉ/); assert.match(t, /Bet365<\/b> → En directo → Baloncesto → NCAAB/); assert.ok(t.length < 4096 && !/undefined|NaN|null/.test(t)); assert.equal(ficha(a, 50).casa, 'duda');
  if (process.env.VER) console.log(t);
});
test('pretemporada de la MLB: importe fijo, sin subida automática', () => assert.ok(SIN_SUBIR.has('BEISBOL_PRIMAVERA')));
