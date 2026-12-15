import test from 'node:test';
import assert from 'node:assert/strict';
import { resultado } from '../src/liquidador.mjs';

const pick = (mercado, linea, enviado) => ({ tipo: 'directo_lab', papel: true, enviado, inicio: enviado,
  resolver: { liga: 'ls.azerbaijan-premier-league', evento: 'ls1852936', dia: enviado.slice(0, 10), minuto: 80, mercado, linea } });
const fetchLS = (d) => async () => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });

test('laboratorio con LiveScore: liquida el menos goles al final', async () => {
  const r = await resultado(pick('ft', 1.5, '2026-12-11T14:06:24.969Z'), fetchLS({ Trh1: '1', Trh2: '0', Tr1: '1', Tr2: '0', Incs: {} }));
  assert.equal(r?.estado, 'ganada');
});
test('laboratorio con LiveScore: espera si el aviso es reciente', async () => {
  const r = await resultado(pick('ft', 1.5, new Date().toISOString()), fetchLS({ Trh1: '1', Trh2: '0', Tr1: '1', Tr2: '0', Incs: {} }));
  assert.equal(r, null);
});
