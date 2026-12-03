import test from 'node:test';
import assert from 'node:assert/strict';
import { fichaEmpate, fichaDirecto, fichaNba, partidosFd } from '../src/ficha.mjs';
import { cargarModelo, cargarSemilla, calcularFeatures, candidato } from '../src/nba-avisos.mjs';

test('ficha de empate: liga, equipos, cara a cara y modelo', () => {
  const r = (d, h, a, hg, ag) => ({ Div: 'SP1', Date: d, HomeTeam: h, AwayTeam: a, FTHG: String(hg), FTAG: String(ag) });
  const hist = [r('10/03/2024', 'Getafe', 'Celta', 1, 1), r('16/08/2026', 'Getafe', 'Betis', 0, 0), r('23/08/2026', 'Celta', 'Betis', 2, 1),
    r('30/08/2026', 'Betis', 'Getafe', 1, 2), r('06/09/2026', 'Celta', 'Getafe', 1, 1)];
  for (let i = 0; i < 8; i++) hist.push(r(`${10 + i}/10/2026`, `X${i}`, `Y${i}`, i % 3, i % 2));
  const l = fichaEmpate({ fecha: '2026-12-05', liga: 'SP1', local: 'Getafe', visitante: 'Celta', cuota: 3.4, pCierre: 0.31, valor: 0.054 }, partidosFd(hist));
  assert.ok(l[0].startsWith('Liga esta temporada:'));
  assert.ok(l.some((x) => x.startsWith('Getafe: 2 empates en 3')));
  assert.ok(l.some((x) => x.includes('Cara a cara (últimos 2): 1-1, 1-1 → 2 empates')));
  assert.ok(l.at(-1).includes('ventaja 5,4 %'));
});

test('ficha del directo: historia de la liga y de 92 ligas', () => {
  const l = fichaDirecto({ liga: 'ger.1', minuto: 20 }, 1.85);
  assert.ok(l[0].startsWith('En esta liga:'));
  assert.ok(/cuota justa \d,\d\d/.test(l[1]));
});

test('ficha NBA: rasgos del modelo en frases', () => {
  const modelo = cargarModelo(), hist = cargarSemilla(), g0 = hist[hist.length - 1];
  const g = { ...g0, game_id: 'x', open_total: g0.open_total ?? 225.5, open_spread_home: g0.open_spread_home ?? -3.5 };
  const c = candidato(g, calcularFeatures(g, hist.slice(0, -1), modelo), modelo);
  const l = fichaNba(c);
  assert.ok(l.length >= 4);
  assert.ok(l.some((x) => x.startsWith('Descanso:')));
  assert.ok(l.some((x) => x.startsWith('A favor del pick:')));
});
