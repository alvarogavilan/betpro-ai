import test from 'node:test';
import assert from 'node:assert/strict';
import { auditoria } from '../src/auditoria-real.mjs';

test('auditoría: por tipo, ligas malas y apostables según Smarkets', () => {
  const ahora = Date.parse('2026-12-31T00:00:00Z'), env = '2026-12-20T00:00:00Z';
  const ps = [];
  for (let i = 0; i < 10; i++) ps.push({ tipo: 'directo', enviado: env, cuota: 2, estado: i < 2 ? 'ganada' : 'perdida', resolver: { liga: 'ls.mala' }, smarkets: { cuota: i < 5 ? 2.1 : 1.8, cuotaNeta: 2.08 } });
  ps.push({ tipo: 'nfl', enviado: env, cuota: 1.87, estado: 'ganada' });
  const t = auditoria(ps, 30, ahora);
  assert.match(t, /nfl: 1\/1/); assert.match(t, /ls\.mala \(10 picks/); assert.match(t, /cuota mínima en <b>5<\/b> \(50 %\)/);
});
