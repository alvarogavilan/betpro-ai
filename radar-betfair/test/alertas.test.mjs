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

test('los picks de la app marcan «avisará» con el mismo criterio que el aviso de Telegram', async () => {
  const A = await import('../src/alertas-directo.mjs');
  const { marcarMetodo } = await import('../src/picks.mjs');
  const B = A.cargarBiblioteca(new URL('../analizador/fc.json', import.meta.url));
  const fx = [{ Div: 'SC0', HomeTeam: 'Rangers', AwayTeam: 'Dundee United' }, { Div: 'E2', HomeTeam: 'Barnsley', AwayTeam: 'Wycombe' }];
  const picks = await marcarMetodo(fx.map((f) => ({ partido: `${f.HomeTeam} - ${f.AwayTeam}`, prob1T: 0.8 })), fx);
  const live = (h, a, c, l) => ({ fixture: { id: 1, status: { elapsed: 12, short: '1H' } }, league: { country: c, name: l }, teams: { home: { name: h }, away: { name: a } }, goals: { home: 0, away: 0 } });
  for (const p of picks) {
    const f = fx.find((x) => p.partido === `${x.HomeTeam} - ${x.AwayTeam}`);
    const c = f.Div === 'SC0' ? ['Scotland', 'Premiership'] : ['England', 'League One'];
    const avisa = A.candidatos(B, [live(f.HomeTeam, f.AwayTeam, ...c)]).length > 0;
    assert.equal(p.avisara, avisa, p.partido);
  }
});

test('vigilancia: lee la cuota «más de 0.5 en la 1ª parte» y estima cuándo llega a 1.50', async () => {
  const A = await import('../src/alertas-directo.mjs');
  const item = { odds: [{ name: 'Fulltime Result', values: [{ value: 'Home', odd: '2.1' }] },
    { name: 'Over/Under (1st Half)', values: [{ value: 'Over', handicap: '1.5', odd: '3.2' }, { value: 'Over', handicap: '0.5', odd: '1.53' }, { value: 'Under', handicap: '0.5', odd: '2.4' }] }] };
  assert.equal(A.cuotaMas05Primera(item), 1.53);
  assert.equal(A.cuotaMas05Primera({ odds: [{ name: '1st Half Goals', values: [{ value: 'Over 0.5', odd: '1.44', suspended: true }] }] }), null);
  assert.equal(A.cuotaMas05Primera({ odds: [{ name: 'Over/Under Line', values: [{ value: 'Over', handicap: '0.5', odd: '1.1' }] }] }), null);
  // la cuota estimada sube con los minutos y, con un 75 %, llega a 1.50 hacia el minuto 15-25
  assert.ok(A.cuotaEstimada(0.75, 10, 20) > A.cuotaEstimada(0.75, 10, 10));
  let m = 10; while (m < 40 && A.cuotaEstimada(0.75, 10, m) < 1.5) m++;
  assert.ok(m >= 15 && m <= 25, `minuto ${m}`);
  const txt = A.mensaje({ liga: 'X - Y', local: 'A', visitante: 'B', minuto: 18, prob: 0.75, ligaP: 0.74, eq: 0.76, n0: 50, racha: 0.8 }, null, { real: true, valor: 1.52 });
  assert.match(txt, /ENTRA YA/); assert.match(txt, /1\.52/);
});

test('reconoce variantes de nombres del directo en su país', async () => {
  const A = await import('../src/alertas-directo.mjs');
  const nom = (n, p) => { const i = A.buscarEquipo(B, n, p); return i == null ? null : B.FC.equipos[i][0]; };
  assert.equal(nom('Bayern München', 'Germany'), 'Bayern Munich');
  assert.equal(nom('Borussia Mönchengladbach', 'Germany'), 'B. Monchengladbach');
  assert.equal(nom('Sepsi OSK Sfantu Gheorghe', 'Romania'), 'Sepsi Sf. Gheorghe');
  assert.equal(nom('CFR 1907 Cluj', 'Romania'), 'CFR Cluj');
  assert.equal(nom('GO Ahead Eagles', 'Netherlands'), 'G.A. Eagles');   // su liga, no la copa
  assert.equal(nom('Hapoel Ramat Gan', 'Israel'), null);                 // «Hapoel» solo no basta
  // ligas con «Super»/«Championship» en el nombre son ligas, no copas
  assert.equal(A.internacional({ pais: 'Turkey', nombre: 'Super Lig' }), false);
  assert.equal(A.internacional({ pais: 'England', nombre: 'Championship' }), false);
  assert.equal(A.internacional({ pais: 'Spain', nombre: 'Supercopa' }), true);
});
