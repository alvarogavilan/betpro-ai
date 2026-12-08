import test from 'node:test';
import assert from 'node:assert/strict';
import { minutoLS, enJuegoLS, mismoPartido, diaLS } from '../src/livescore.mjs';

test('clave de liga sin temporada', async () => {
  const { claveLS } = await import('../src/livescore.mjs');
  assert.equal(claveLS({ Cnm: 'Italy', CompN: 'Serie A 25/26' }), 'ls.italy-serie-a');
  assert.equal(claveLS({ Cnm: 'England', CompN: 'National League North' }), 'ls.england-national-league-north');
});
test('minuto de LiveScore', () => {
  assert.equal(minutoLS("23'"), 23); assert.equal(minutoLS("45+2'"), 45); assert.equal(minutoLS('HT'), null); assert.equal(minutoLS('FT'), null);
});
test('partido en juego con el formato de ESPN', () => {
  const p = enJuegoLS({ CompId: '77', Cnm: 'Spain', CompN: 'Segunda Federacion' }, { Eid: '9', Eps: "24'", T1: [{ Nm: 'Ourense' }], T2: [{ Nm: 'Arenteiro' }], Tr1: '2', Tr2: '0' });
  assert.deepEqual([p.liga, p.parte, p.minuto, p.gl, p.gv, p.id], ['ls.spain-segunda-federacion', 1, 24, 2, 0, 'ls9']);
  assert.equal(enJuegoLS({ CompId: '1' }, { Eps: "61'", T1: [{ Nm: 'a' }], T2: [{ Nm: 'b' }] }).parte, 2);
});
test('mismo partido en ESPN y LiveScore', () => {
  assert.ok(mismoPartido({ local: 'Real Sociedad B', visitante: 'CD Lugo', gl: 1, gv: 1 }, { local: 'Sociedad B', visitante: 'Lugo', gl: 1, gv: 1 }));
  assert.ok(!mismoPartido({ local: 'Lugo', visitante: 'Ourense', gl: 1, gv: 1 }, { local: 'Lugo', visitante: 'Ourense', gl: 2, gv: 1 }));
});
test('historia de un día: minutos y lado de los goles de la 1ª parte', async () => {
  const fake = async (u) => ({ ok: true, json: async () => u.includes('/date/') ? { Stages: [{ CompId: '5', Cnm: 'Italy', CompN: 'Serie D', Events: [
    { Eid: '1', Eps: 'FT', Trh1: '1', Trh2: '1' }, { Eid: '2', Eps: 'FT', Trh1: '0', Trh2: '1' }, { Eid: '3', Eps: 'NS' }] }] }
    : { Incs: { '1': [{ Min: 30, Sc: [1, 1] }, { Min: 12, Sc: [1, 0] }, { Min: 20, IT: 43 }] } } });
  const f = await diaLS('2026-03-01', fake, 0);
  assert.equal(f.length, 2);
  assert.deepEqual(f[0], { liga: 'ls.italy-serie-d', nombre: 'Italy: Serie D', fecha: '2026-03-01', ht: 2, m1: [12, 30], e1: 'lv' });
  assert.equal(f[1].ht, 1);
});
test('liquidación de un aviso de LiveScore', async () => {
  const { resultado } = await import('../src/liquidador.mjs');
  const fake = async () => ({ ok: true, json: async () => ({ Trh1: '2', Trh2: '1', Incs: { '1': [{ Min: 10, Sc: [1, 0] }, { Min: 20, Sc: [1, 1] }, { Min: 40, Sc: [2, 1] }] } }) });
  const r = { tipo: 'directo', seleccion: 'min 24', resolver: { liga: 'ls.5', evento: 'ls99', dia: '2026-12-06', minuto: 24 } };
  const x = await resultado(r, fake);
  assert.equal(x.estado, 'ganada'); assert.match(x.detalle, /min 10', 20', 40'/);
  const y = await resultado({ ...r, resolver: { ...r.resolver, minuto: 42 } }, fake);
  assert.equal(y.estado, 'nula');
});
test('las fases de una liga se juntan (grupos, Apertura/Clausura, play-off)', async () => {
  const { claveLS, reclave } = await import('../src/livescore.mjs');
  assert.equal(claveLS({ Cnm: 'Italy', CompN: 'Serie D: Group E' }), 'ls.italy-serie-d');
  assert.equal(claveLS({ Cnm: 'Bolivia', CompN: 'Primera División: Apertura' }), 'ls.bolivia-primera-division');
  assert.equal(claveLS({ Cnm: 'Sweden', CompN: 'Division 1: North' }), 'ls.sweden-division-1-north');
  assert.equal(reclave({ liga: 'ls.9', nombre: 'Italy: Serie D: Group B 25/26', ht: 0 }).liga, 'ls.italy-serie-d');
});
test('ligas de LiveScore: colchón del 3 %', async () => {
  const { cuotaMinima } = await import('../src/directo-espn.mjs');
  const { tablaDirecto } = await import('../src/ficha.mjs');
  const T = tablaDirecto(); T.ligas['ls.prueba'] = { fuente: 'livescore', menor: true, por_minuto: {} }; T.desplazamiento['ls.prueba'] = 0;
  T.ligas['ls.prueba2'] = { fuente_espn: true, menor: true, por_minuto: {} }; T.desplazamiento['ls.prueba2'] = 0;
  const a = cuotaMinima(24, false, 'ls.prueba', 0), b = cuotaMinima(24, false, 'ls.prueba2', 0);
  assert.ok(a < b && Math.abs(a / b - 1.03 / 1.10) < 0.02);
  delete T.ligas['ls.prueba']; delete T.ligas['ls.prueba2'];
});
test('aviso del directo: cuota de Betfair con comisión y nota de liga menor', async () => {
  const { cuotaBetfair, textoAviso } = await import('../src/directo-espn.mjs');
  assert.equal(cuotaBetfair(2.0), 2.06);
  const { tablaDirecto } = await import('../src/ficha.mjs'); const T = tablaDirecto();
  T.ligas['ls.prueba'] = { fuente: 'livescore', menor: true, por_minuto: {} };
  const t = textoAviso({ liga: 'ls.prueba', nombreLiga: 'Italy: Serie D', local: 'A', visitante: 'B', gl: 1, gv: 1, minuto: 24, parte: 1 }, 100);
  assert.match(t, /Betfair Exchange/); assert.match(t, /Liga menor/);
  delete T.ligas['ls.prueba'];
});

test('mismo partido con nombres distintos en ESPN y LiveScore (aviso repetido del 8/12)', async () => {
  const { mismoPartido, JUVENIL } = await import('../src/livescore.mjs');
  const p = (l, v) => ({ local: l, visitante: v, gl: 0, gv: 2 });
  assert.ok(mismoPartido(p('L.R. Vicenza', 'Mantova'), p('Vicenza', 'Mantova')));
  assert.ok(!mismoPartido(p('Real Madrid', 'Getafe'), p('Real Betis', 'Getafe')));
  assert.ok(JUVENIL.test('ls.uefa-youth-league-uefa-youth-league') && JUVENIL.test('ls.england-premier-league-u18'));
  assert.ok(!JUVENIL.test('ls.euro-u21-2027-qualification') && !JUVENIL.test('esp.1'));
});
