import test from 'node:test';
import assert from 'node:assert/strict';
import { textoComite } from '../src/aviso-comite.mjs';

const base = ['Partidos: 110482 · 2012-07-27..2026-11-30 · ligas 22', 'Reglas probadas: 197',
  '  1X2 D valor vs Pinnacle ≥0.00                        tr +1.0% se +2.5% → ciego +3.7% n=1123 z=+0.74 días verdes 39% temporadas 3/4',
  'APRUEBAN (z ≥ 1,5 en entrenar y elegir, y en el ciego ROI > 0 con z ≥ 2):'];

test('sin reglas aprobadas: plan igual y regla del empate en positivo', () => {
  const t = textoComite({ salida: [...base, '  Ninguna.'] }, '2027-01-01');
  assert.match(t, /110482/); assert.match(t, /197/); assert.match(t, /Ninguna regla nueva/); assert.match(t, /\+3,7%/); assert.match(t, /se mantiene/);
});
test('con regla aprobada: avisa sin activarla y escapa el texto', () => {
  const t = textoComite({ salida: [...base, '  OU <2.5 regla x → ciego +4%'] });
  assert.match(t, /1 regla\(s\) aprueban/); assert.match(t, /&lt;2\.5/);
});
test('regla del empate en negativo: aviso de vigilancia', () => {
  const t = textoComite({ salida: base.map((l) => l.replace('+3.7%', '-2.1%')).concat('  Ninguna.') });
  assert.match(t, /dejado de ganar/);
});
