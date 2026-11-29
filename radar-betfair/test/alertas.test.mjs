import test from 'node:test';
import assert from 'node:assert/strict';
import { cargarBiblioteca, candidatos, mensaje, buscarEquipo } from '../src/alertas-directo.mjs';

const B = cargarBiblioteca(new URL('../analizador/fc.json', import.meta.url));
const F = (h, a, c, l, m, gh = 0, ga = 0) => ({ fixture: { id: `${h}-${a}`, status: { short: '1H', elapsed: m } }, league: { country: c, name: l }, teams: { home: { name: h }, away: { name: a } }, goals: { home: gh, away: ga } });

test('busca equipos por nombre y país, sin mezclar filiales', () => {
  assert.notEqual(buscarEquipo(B, 'Hartlepool United', 'England'), null);
  assert.equal(buscarEquipo(B, 'Ferencvaros II', 'Hungary'), null);
});

test('solo avisa de 0-0 en la 1ª parte entre el minuto 6 y el 20, liga apta y probabilidad ≥ 66 %', () => {
  const L = B.FC.ligas.findIndex((l) => l.nombre === 'Tweede Divisie');
  const eq = B.FC.equipos.filter((e) => e[1] === L).slice(0, 18);
  const fx = []; for (let i = 0; i + 1 < eq.length; i += 2) fx.push(F(eq[i][0], eq[i + 1][0], 'Netherlands', 'Tweede Divisie', 11));
  const cs = candidatos(B, fx);
  assert.ok(cs.length > 0);
  assert.ok(cs.every((c) => c.prob >= 0.66 && c.ligaApta));
  assert.equal(candidatos(B, fx.map((f) => ({ ...f, goals: { home: 1, away: 0 } }))).length, 0);
  assert.equal(candidatos(B, fx.map((f) => ({ ...f, fixture: { ...f.fixture, status: { short: '1H', elapsed: 30 } } }))).length, 0);
  const txt = mensaje(cs[0], { total: 6, puerta: 2 });
  assert.match(txt, /GOL 1ª PARTE/); assert.match(txt, /Netherlands - Tweede Divisie/); assert.match(txt, /≥ 1.50/);
});

test('amistosos de clubes: valora equipos de ligas distintas con la media de sus ligas', () => {
  const L1 = B.FC.ligas.findIndex((l) => l.nombre === 'Tweede Divisie'), L2 = B.FC.ligas.findIndex((l) => l.nombre === 'Eerste Divisie');
  const a = B.FC.equipos.find((e) => e[1] === L1)[0], b = B.FC.equipos.find((e) => e[1] === L2)[0];
  const liga = candidatos(B, [F(a, b, 'Netherlands', 'Eredivisie', 11)]);
  const amistoso = candidatos(B, [F(a, b, 'World', 'Friendlies Clubs', 11)]);
  assert.equal(liga.length, 0);
  assert.ok(Array.isArray(amistoso));
});
