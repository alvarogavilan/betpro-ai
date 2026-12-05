import test from 'node:test';
import assert from 'node:assert/strict';
import { eventoOddsApi, spreadLocal, enJuego, crearApiEspn } from '../src/espn.mjs';
import { cuotaMinima, candidatos, textoAviso } from '../src/directo-espn.mjs';
import { parsearOdds } from '../src/nba-avisos.mjs';

const evNba = { id: '401', date: '2026-12-04T00:30Z', competitions: [{ status: { type: { completed: false } },
  competitors: [{ homeAway: 'home', score: '0', team: { displayName: 'Boston Celtics', abbreviation: 'BOS' } }, { homeAway: 'away', score: '0', team: { displayName: 'New York Knicks', abbreviation: 'NY' } }],
  odds: [{ details: 'BOS -5.5', overUnder: 224.5 }] }] };

test('ESPN NBA → formato The Odds API que entiende el modelo', () => {
  const e = eventoOddsApi(evNba);
  assert.equal(spreadLocal({ details: 'NY -3' }, evNba.competitions[0].competitors[0], evNba.competitions[0].competitors[1]), 3);
  const [c] = parsearOdds([e]);
  assert.equal(c.total, 224.5); assert.equal(c.spread_home, -5.5);
});
test('API ESPN simulada: /odds y /scores', async () => {
  const fin = structuredClone(evNba); fin.competitions[0].status.type.completed = true; fin.competitions[0].competitors[0].score = '110'; fin.competitions[0].competitors[1].score = '101';
  const f = async (u) => ({ ok: true, json: async () => ({ events: u.includes('20261203') ? [fin] : [evNba] }) });
  const api = crearApiEspn(f, () => new Date('2026-12-03T10:00:00Z'));
  const o = await api('/v4/sports/basketball_nba/odds'); assert.equal(o.ok, true); assert.equal(o.data.length, 1);
  const s = await api('/v4/sports/basketball_nba/scores'); assert.equal(s.data.find((x) => x.completed).scores[0].score, '110');
});
process.env.DIRECTO_DESDE = '17';   // las pruebas antiguas usan la ventana 17-26; la nueva por defecto (22-26) se prueba abajo
test('directo: aviso solo con 2 goles, 1ª parte y minuto 17-26, una vez', () => {
  const ev = (min, gl, gv, per = 1) => ({ id: `x${min}${gl}${gv}${per}`, competitions: [{ status: { period: per, displayClock: `${min}'`, type: { state: 'in' } },
    competitors: [{ homeAway: 'home', score: String(gl), team: { displayName: 'Ajax' } }, { homeAway: 'away', score: String(gv), team: { displayName: 'PSV' } }] }] });
  const ps = [enJuego(ev(20, 1, 1), 'ned.1'), enJuego(ev(20, 2, 1), 'ned.1'), enJuego(ev(30, 1, 1), 'ned.1'), enJuego(ev(20, 1, 1, 2), 'ned.1')];
  const c = candidatos(ps); assert.equal(c.length, 1);
  assert.equal(cuotaMinima(20, false), 1.85); assert.equal(cuotaMinima(21, false), 1.89); assert.equal(cuotaMinima(30, false), null);
  assert.equal(cuotaMinima(20, false, 'ned.1'), 1.94, 'Eredivisie: liga algo menos goleadora, pide más'); assert.ok(cuotaMinima(20, false, 'swe.1') < 1.85);
  assert.match(textoAviso(c[0], 400), /≥ 2,02/); assert.match(textoAviso(c[0], 400), /3 €/);
  assert.equal(candidatos(ps, { [c[0].id]: 1 }).length, 0);
  assert.equal(candidatos([enJuego(ev(24, 0, 2), 'uru.1')]).length, 0, 'Uruguay: sin historia suficiente (ESPN sin minutos hasta 2026), no se avisa');
  assert.equal(candidatos([enJuego(ev(24, 0, 2), 'par.1')]).length, 1, 'Paraguay ya tiene historia propia (ESPN)');
  assert.ok(cuotaMinima(20, false, undefined, 2) < 1.85 && cuotaMinima(20, false, undefined, 0) > 1.85, '2-0 pide menos cuota que 1-1');
  assert.ok(cuotaMinima(20, false, 'eng.1', -2) < cuotaMinima(20, false, 'eng.1', 0), '0-2 igual que 2-0');
  assert.ok(cuotaMinima(24, false, 'par.1') > cuotaMinima(24, false), 'Paraguay convierte menos: pide más cuota');
  assert.ok(cuotaMinima(20, false, 'usa.1') >= 1.80, 'liga de ESPN: colchón del 5 % aunque sea goleadora');
  assert.equal(candidatos([enJuego(ev(24, 0, 2), 'bra.1')]).length, 1);
});

test('directo: no avisa hasta que el marcador de 2 goles aguanta 3 minutos (goles anulados por el VAR)', async () => {
  const { confirmados } = await import('../src/directo-espn.mjs');
  const v = {}, p = { id: 'e1', gl: 1, gv: 1 }, t0 = 1_000_000;
  assert.equal(confirmados([p], v, t0, 180).length, 0, 'primera vez: solo se apunta');
  assert.equal(confirmados([p], v, t0 + 90_000, 180).length, 0, 'a los 90 s aún no');
  assert.equal(confirmados([{ ...p, gl: 0 }], v, t0 + 120_000, 180).length, 0, 'gol anulado: vuelve a empezar');
  assert.equal(confirmados([p], v, t0 + 150_000, 180).length, 0, 'vuelve el 1-1: cuenta desde cero');
  assert.equal(confirmados([p], v, t0 + 340_000, 180).length, 1, 'tras 3 minutos estable: avisa');
});

test('beneficio usa la cuota tomada de verdad si está apuntada', async () => {
  const { beneficio } = await import('../src/liquidador.mjs');
  assert.equal(Math.round(beneficio({ estado: 'ganada', importe: 100, cuota: 2.05, cuotaTomada: 2.36 })), 136);
  assert.equal(Math.round(beneficio({ estado: 'ganada', importe: 100, cuota: 2.05 })), 105);
});

test('directo aprende de los picks reales: dos fallos en la Bundesliga suben su cuota mínima un poco, no a lo loco', async () => {
  const { aprenderDeResultados, cuotaMinima, VIVO } = await import('../src/directo-espn.mjs');
  const antes = cuotaMinima(19, true, 'ger.1', 0);
  const pk = (estado, cuota) => ({ tipo: 'directo', estado, cuota, resolver: { liga: 'ger.1' } });
  aprenderDeResultados([pk('perdida', 1.88), pk('perdida', 1.79), pk('pendiente', 2), pk('ganada', 2, ), { ...pk('perdida', 2), resolver: { liga: 'ita.1' } }].slice(0, 2));
  assert.ok(VIVO['ger.1'] < 0 && VIVO['ger.1'] > -0.1, `Δ ${VIVO['ger.1']}`);
  const despues = cuotaMinima(19, true, 'ger.1', 0);
  assert.ok(despues > antes && despues < antes * 1.05, `${antes} → ${despues}`);
  aprenderDeResultados(Array.from({ length: 12 }, () => pk('perdida', 1.85)));
  assert.ok(cuotaMinima(19, true, 'ger.1', 0) > despues * 1.05, 'una racha larga pesa mucho más');
  aprenderDeResultados([]); assert.equal(cuotaMinima(19, true, 'ger.1', 0), antes);
});

test('directo: por defecto solo avisa del minuto 22 al 26 (revisión del 5/12)', () => {
  delete process.env.DIRECTO_DESDE;
  assert.equal(cuotaMinima(17, false), null); assert.equal(cuotaMinima(21, false), null);
  assert.ok(cuotaMinima(22, false) > 1.85); assert.ok(cuotaMinima(26, false) > 0); assert.equal(cuotaMinima(27, false), null);
  process.env.DIRECTO_DESDE = '17';
});

test('directo: no avisa de competiciones que Bet365 no ofrece (NCAA)', async () => {
  const { conDatos } = await import('../src/directo-espn.mjs');
  assert.equal(conDatos('usa.ncaa.w.1'), false); assert.equal(conDatos('eng.1'), true);
});

test('colchón del 10 % en ligas menores', async () => {
  const { cuotaMinima } = await import('../src/directo-espn.mjs');
  const { tablaDirecto } = await import('../src/ficha.mjs');
  const T = tablaDirecto(); T.ligas['zz.menor'] = { menor: true, fuente_espn: true }; T.ligas['zz.espn'] = { fuente_espn: true };
  T.desplazamiento['zz.menor'] = 0; T.desplazamiento['zz.espn'] = 0;
  const a = cuotaMinima(25, false, 'zz.menor', 0), b = cuotaMinima(25, false, 'zz.espn', 0);
  assert.ok(Math.abs(a / b - 1.10 / 1.05) < 0.01, `${a} frente a ${b}`);
  delete T.ligas['zz.menor']; delete T.ligas['zz.espn'];
});
