import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { haciaFuera, mediaTemp, vientoEn, totalDe, preparar, texto, avisar, empuje, aperturaDe, normalDe, gfsVispera, formulaDe, REGLAS } from '../src/beisbol-tiempo.mjs';
import { resultado, textoDia } from '../src/liquidador.mjs';
import { leer } from '../src/registro.mjs';
import { especialistaDe } from '../src/vigilante.mjs';
import { pausaManual } from '../src/plan.mjs';

const T = new Date('2027-02-27T14:00:00Z'), H = (t0, temp, v, dir) => ({ time: [...Array(48)].map((_, i) => new Date(t0 + i * 3600e3).toISOString().slice(0, 13) + ':00'), temperature_2m: Array(48).fill(temp), wind_speed_10m: Array(48).fill(v), wind_direction_10m: Array(48).fill(dir) });
const hora0 = Date.parse('2027-02-27T00:00Z');
const ev = (id, tipo, sede, o = [{ provider: { name: 'DraftKings' }, overUnder: 12.5 }]) => ({ id, date: '2027-02-27T18:05Z', season: { type: tipo }, status: { type: { state: 'pre' } }, competitions: [{ venue: sede, odds: o, competitors: [{ homeAway: 'home', team: { id: '1', displayName: 'Local' } }, { homeAway: 'away', team: { id: '2', displayName: 'A&M' } }] }] });
const red = (temp, v, dir) => async (u) => ({ ok: true, json: async () => (u.includes('college-baseball/scoreboard') ? { events: [ev('10', 2, { fullName: 'X', address: { city: 'Nashville', state: 'TN' } })] }
  : u.includes('mlb/scoreboard') ? { events: [ev('20', 1, { fullName: 'JetBlue Park at Fenway South' }, [{ provider: { name: 'Bet 365' }, overUnder: 9 }]), ev('21', 2, { fullName: 'JetBlue Park' })] }
  : u.includes('geocoding') ? { results: [{ admin1: 'Indiana', latitude: 1, longitude: 1 }, { admin1: 'Tennessee', latitude: 36.1, longitude: -86.8 }] } : { hourly: H(hora0, temp, v, dir) }) });

test('viento: el signo es el bueno (sopla desde el centro del campo → en contra)', () => {
  assert.ok(Math.abs(haciaFuera(10, 45, 45) + 10) < 1e-9); assert.ok(Math.abs(haciaFuera(10, 225, 45) - 10) < 1e-9); assert.ok(Math.abs(haciaFuera(10, 135, 45)) < 1e-9);
  const h = H(hora0, 5, 8, 101.7); assert.ok(Math.abs(vientoEn(h, '2027-02-27T18:05:00.000Z', 101.7) + 8) < 1e-9); assert.equal(mediaTemp(h, '2027-02-27T18:05:00.000Z'), 5); assert.equal(mediaTemp(h, '2027-04-01T18:05:00.000Z'), null);
});
test('línea: mediana previa, sin las casas en directo', () => {
  assert.equal(totalDe([{ provider: { name: 'ESPN BET - Live Odds' }, overUnder: 5.5 }, { provider: { name: 'Bet 365' }, overUnder: 12 }]), 12); assert.equal(totalDe([]), null);
  assert.equal(preparar({ clave: 'frio', total: 12 }).base, 11.5); assert.equal(preparar({ clave: 'viento', total: 9.5 }).pel[0].linea, 11.5);
  // total entero: el Menos baja a 11,5 y el Más SUBE a 9,5 (2/01/2027)
  assert.equal(preparar({ clave: 'calor', total: 9 }).base, 9.5); assert.equal(preparar({ clave: 'calor', total: 8.5 }).base, 8.5); assert.equal(preparar({ clave: 'frio', total: 9 }).base, 8.5);
  for (const R of Object.values(REGLAS)) for (const e of R.escalera) assert.ok(e.cuotaMin * e.acierto / 100 > 1.02);
});
test('avisa solo si se cumple, una vez, y en pausa va a papel', async () => {
  assert.ok(pausaManual('BEISBOL_FRIO', {})); assert.ok(pausaManual('BEISBOL_VIENTO', {}));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), L = (x) => { const p = path.join(d, x); fs.mkdirSync(p); return p; }, l1 = L('a'), l2 = L('b'); const M = []; let enviados = 0;
  const o = { ahora: T, enviar: async (t) => { M.push(t); enviados++; return true; }, id: () => 5, sinc: () => {}, log: () => {} };
  assert.equal(await avisar(l1, { ...o, f: red(5, 9, 101.7), pausa: () => 'x' }), 0); assert.equal(enviados, 0); assert.deepEqual(leer(l1, 3000).map((r) => r.papel), [true, true]);
  assert.equal(await avisar(l2, { ...o, f: red(5, 9, 101.7), pausa: () => false }), 2);   // 2.ª vez: nada
  assert.equal(await avisar(l2, { ...o, f: red(5, 9, 101.7), pausa: () => false }), 0);
  for (const t of M) { assert.ok(/MENOS de/.test(t) && t.includes('A&amp;M') && t.includes('SÁBADO') && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096); }
  assert.ok(M.some((t) => t.includes('14,5 carreras') && t.includes('5 °C'))); assert.ok(M.some((t) => t.includes('10,5 carreras') && t.includes('14 km/h')), M[1]);
  const r = leer(l2, 3000).find((x) => /viento/.test(x.id)); assert.equal(especialistaDe(r), 'BEISBOL_VIENTO');
  const J = (h, a, p = 9) => async () => ({ ok: true, json: async () => ({ header: { competitions: [{ status: { period: p, type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } }) });
  const x = await resultado(r, J(4, 0)); assert.equal(x.estado, 'ganada'); assert.match(x.detalle, /carreras/); assert.equal((await resultado(r, J(9, 8))).estado, 'perdida'); assert.equal((await resultado(r, J(1, 0, 6))).estado, 'nula');
  assert.match(textoDia('2027-02-27', [{ ...r, ...x }], [{ ...r, ...x }], [{ ...r, ...x }]), /Béisbol \(tiempo\) desde el inicio:<\/b> 1 de 1/);
});
test('con calor y viento a favor no hay nada', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')); let n = 0;
  const mod = await import('../src/beisbol-tiempo.mjs?limpio'); assert.equal(await mod.avisar(d, { ahora: T, f: red(20, 9, 281.7), enviar: async () => { n++; return true; }, id: () => 1, sinc: () => {}, log: () => {}, pausa: () => false }), 0); assert.equal(n, 0); assert.equal(leer(d, 3000).length, 0);
});

test('calor en la MLB: usa la previsión de la víspera y la línea de apertura, y avisa a Más', async () => {
  const campo = ['X', 1, 1, 0, { 6: 70 }], R = REGLAS.calor;
  assert.ok(empuje(campo, '2027-06-10T23:05:00Z', { temp: 84, fuera: 0 }).valor < R.corte); assert.ok(empuje(campo, '2027-06-10T23:05:00Z', { temp: 84.2, fuera: 0 }).valor >= R.corte);
  assert.equal(empuje(campo, '2027-07-10T23:05:00Z', { temp: 99, fuera: 0 }), null); assert.ok(empuje(campo, '2027-07-01T02:05:00Z', { temp: 90, fuera: 0 }));   // aún es 30 de junio allí
  assert.equal(aperturaDe([{ provider: { name: 'DraftKings' }, open: { total: { american: '8.5' } } }]), 8.5); assert.equal(aperturaDe([{ provider: { name: 'X' }, overUnder: 9 }]), null);
  const T6 = new Date('2027-06-10T10:00:00Z'), pedidos = [];
  const evm = (id, o = {}) => ({ id, date: '2027-06-10T23:05Z', season: { type: 2 }, status: { type: { state: 'pre' } }, competitions: [{ venue: { fullName: 'Fenway Park' }, competitors: [{ homeAway: 'home', team: { id: '1', displayName: 'Boston Red Sox' } }, { homeAway: 'away', team: { id: '2', displayName: 'New York Yankees' } }], ...o }] });
  const red6 = (temp, d1 = temp) => async (u) => { pedidos.push(u); const time = [...Array(48)].map((_, i) => new Date(Date.parse('2027-06-10T00:00Z') + i * 3600e3).toISOString().slice(0, 13) + ':00'), n = (x) => Array(48).fill(x);
    return { ok: true, json: async () => (u.includes('/mlb/scoreboard') ? { events: [evm('30'), evm('31', { neutralSite: true }), evm('32', { venue: { fullName: 'Tropicana Field' } })] } : u.includes('scoreboard') ? { events: [] }
      : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: 9.5, open: { total: { american: '9' } } }] } : { hourly: { time, temperature_2m_previous_day1: n(d1), wind_speed_10m_previous_day1: n(0), wind_direction_10m_previous_day1: n(0), temperature_2m: n(temp), wind_speed_10m: n(0), wind_direction_10m: n(0) } }) }; };
  const L = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), M = [], o = { ahora: T6, enviar: async (t) => { M.push(t); return true; }, id: () => 7, sinc: () => {}, log: () => {} };
  assert.equal(pausaManual('BEISBOL_CALOR', {}), null);
  const m1 = await import('../src/beisbol-tiempo.mjs?calor1'); assert.equal(await m1.avisar(L(), { ...o, f: red6(95, 74), pausa: () => false }), 0);   // la de hoy no cuenta: manda la víspera
  const m2 = await import('../src/beisbol-tiempo.mjs?calor2'), l = L(); assert.equal(await m2.avisar(l, { ...o, f: red6(74, 90), pausa: () => false }), 1); assert.equal(await m2.avisar(l, { ...o, f: red6(74, 90), pausa: () => false }), 0);
  assert.ok(pedidos.some((u) => u.includes('previous-runs-api')));
  const t = M[0]; assert.ok(/MÁS de 7,5 carreras/.test(t) && /Más de 8,5/.test(t) && /Más de 9,5/.test(t) && t.includes('1,45') && !/MENOS|undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = leer(l, 3000)[0]; assert.equal(especialistaDe(r), 'BEISBOL_CALOR'); assert.equal(r.resolver.lado, 'OVER');
  const J = (h, a, p = 9) => async () => ({ ok: true, json: async () => ({ header: { competitions: [{ status: { period: p, type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(a) }] }] } }) });
  const x = await resultado(r, J(5, 3)); assert.equal(x.estado, 'ganada'); assert.deepEqual(x.otras.map((y) => y.estado), ['perdida', 'perdida']); assert.equal((await resultado(r, J(3, 3))).estado, 'perdida'); assert.equal((await resultado(r, J(9, 8, 6))).estado, 'nula');
});

test('frío raro: compara la previsión GFS de la víspera con lo normal de ese campo y esas fechas', async () => {
  const ini = '2027-02-27T18:05:00.000Z', n = normalDe(36.1, -86.8, ini); assert.ok(n > 6 && n < 18, String(n)); assert.equal(normalDe(0, 0, ini), null); assert.equal(normalDe(36.1, -86.8, '2027-09-27T18:05:00.000Z'), null);
  assert.ok(normalDe(36.1, -86.8, '2027-05-27T18:05:00.000Z') > n + 8); assert.equal(pausaManual('BEISBOL_RARO', {}), null);
  const G = (t) => ({ horas: Object.fromEntries([...Array(72)].map((_, i) => [new Date(hora0 + i * 3600e3).toISOString().slice(0, 13), Array(400).fill(t)])) });
  assert.equal(gfsVispera(36.1, -86.8, ini, G(3)), 3); assert.equal(gfsVispera(36.1, -86.8, ini, { horas: {} }), null); assert.equal(gfsVispera(0, 0, ini, G(3)), null);
  const D = { horas: { '2027-02-27T18': Array(400).fill(1), '2027-02-27T19': Array(400).fill(2), '2027-02-27T20': Array(400).fill(3) } };   // y media → hora par, como en el examen
  assert.deepEqual(['T18:30', 'T19:30', 'T18:31', 'T19:29'].map((h) => gfsVispera(36.1, -86.8, `2027-02-27${h}:00Z`, D)), [1, 3, 2, 2]);
  const L = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), M = [], o = { ahora: T, f: red(25, 0, 0), enviar: async (t) => { M.push(t); return true; }, id: () => 9, sinc: () => {}, log: () => {}, pausa: (e) => e !== 'BEISBOL_RARO' };
  const con = async (k, t, l = L()) => { process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); if (t != null) fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify(G(t))); const r = await (await import(`../src/beisbol-tiempo.mjs?raro${k}`)).avisar(l, o); delete process.env.GFS_CAMPOS; return r; };
  const l = L(); assert.equal(await con(0, null), 0); assert.equal(await con(1, n - 7.5), 0); assert.equal(await con(2, n - 8.5, l), 1); assert.equal(await con(3, n - 8.5, l), 0);
  const t = M[0]; assert.ok(/FRÍO RARO/.test(t) && /MENOS de 14,5 carreras/.test(t) && t.includes('1,47') && /menos de lo normal/.test(t) && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = leer(l, 3000)[0]; assert.equal(especialistaDe(r), 'BEISBOL_RARO'); assert.ok(r.importe > 0);
  // sin ninguna línea en ESPN: sale el aviso igual y, cuando aparece la línea, se apunta sin repetir mensaje
  const f0 = o.f, l9 = L(), antes = M.length; o.f = async (u) => { const x = await f0(u); return u.includes('/odds') ? { ok: true, json: async () => ({ items: [] }) } : { ok: true, json: async () => { const j = await x.json(); for (const e of j.events || []) for (const c of e.competitions || []) delete c.odds; return j; } }; };
  const cerca = +new Date((await (await f0('college-baseball/scoreboard')).json()).events[0].date) - 9 * 3600e3, T0 = o.ahora; o.ahora = new Date(cerca);
  assert.equal(await con(7, n - 8.5, l9), 1); assert.match(M[antes], /la línea normal \+ 2/); assert.equal(leer(l9, 3000)[0].resolver.linea, null);
  o.f = f0; assert.equal(await con(8, n - 8.5, l9), 0); assert.equal(M.length, antes + 1); assert.equal(leer(l9, 3000)[0].resolver.linea, 14.5); o.ahora = T0;
});

test('vuelo en la MLB: viento a favor raro para ese campo → Más, sin repetir si ya avisó el calor', async () => {
  const { vueloDe } = await import('../src/beisbol-tiempo.mjs'), ini = '2027-04-10T23:05:00.000Z', V = { 'Boston Red Sox': ['Fenway Park', 42.3, -71.1, 46, { 4: [50, -2] }] }, g = (t, w) => ({ mlb: { '2027-04-10T23': { 'Boston Red Sox': [t, w] } } });
  assert.ok(Math.abs(vueloDe('Boston Red Sox', ini, g(60, 8), V).valor - 33.3) < 1e-9); assert.equal(vueloDe('Boston Red Sox', ini, { horas: {} }, V), null); assert.equal(vueloDe('Boston Red Sox', '2027-06-10T23:05:00.000Z', g(60, 8), V), null); assert.equal(vueloDe('Otro', ini, g(60, 8), V), null);
  const T4 = new Date('2027-04-10T10:00:00Z'), evm = { id: '40', date: '2027-04-10T23:05Z', season: { type: 2 }, status: { type: { state: 'pre' } }, competitions: [{ venue: { fullName: 'Fenway Park' }, competitors: [{ homeAway: 'home', team: { id: '1', displayName: 'Boston Red Sox' } }, { homeAway: 'away', team: { id: '2', displayName: 'New York Yankees' } }] }] };
  const red4 = (temp) => async (u) => { const time = [...Array(48)].map((_, i) => new Date(Date.parse('2027-04-10T00:00Z') + i * 3600e3).toISOString().slice(0, 13) + ':00'), n = (x) => Array(48).fill(x);
    return { ok: true, json: async () => (u.includes('/mlb/scoreboard') ? { events: [evm] } : u.includes('scoreboard') ? { events: [] } : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: 9, open: { total: { american: '8.5' } } }] } : { hourly: { time, temperature_2m_previous_day1: n(temp), wind_speed_10m_previous_day1: n(0), wind_direction_10m_previous_day1: n(0) } }) }; };
  const L = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), o = (M) => ({ ahora: T4, enviar: async (t) => { M.push(t); return true; }, id: () => 11, sinc: () => {}, log: () => {}, pausa: () => false });
  const con = async (k, w, temp, l = L(), M = []) => { process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: {}, ...g(52, w) })); const n = await (await import(`../src/beisbol-tiempo.mjs?vuelo${k}`)).avisar(l, { ...o(M), f: red4(temp) }); delete process.env.GFS_CAMPOS; return [n, M, l]; };
  assert.equal((await con(1, 3, 50))[0], 0);
  const [n, M, l] = await con(2, 14, 50); assert.equal(n, 1); const t = M[0]; assert.ok(/VIENTO A FAVOR/.test(t) && /MÁS de 6,5 carreras/.test(t) && t.includes('1,44') && /empujará la bola hacia fuera a unos 23 km\/h/.test(t) && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = leer(l, 3000)[0]; assert.equal(especialistaDe(r), 'BEISBOL_VUELO'); assert.equal(r.resolver.lado, 'OVER'); assert.equal((await con(3, 14, 50, l))[0], 0);
  const [n2, M2] = await con(4, 14, 85); assert.equal(n2, 1); assert.ok(/CALOR/.test(M2[0]));   // los dos a la vez: un solo aviso
  assert.match(pausaManual('BEISBOL_VUELO', {}), /Bet365/);   // desde el 2/01/2027, solo en papel
  const l5 = L(); process.env.GFS_CAMPOS = path.join(l5, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: {}, ...g(52, 14) })); const B = await import('../src/beisbol-tiempo.mjs?vuelo5'), M5 = [], o5 = { ...o(M5), pausa: (e) => e === 'BEISBOL_VUELO' };
  assert.equal(await B.avisar(l5, { ...o5, f: red4(50) }), 0); assert.equal(leer(l5, 3000)[0].papel, true); assert.equal(await (await import('../src/beisbol-tiempo.mjs?vuelo6')).avisar(l5, { ...o5, f: red4(85) }), 1); assert.match(M5[0], /CALOR/); delete process.env.GFS_CAMPOS;   // en papel no calla al calor
});

test('viento en contra en el universitario: 10 mph menos de lo normal en ese campo → Menos, sin repetir con el frío raro', async () => {
  const { contraDe } = await import('../src/beisbol-tiempo.mjs'), ini = '2027-04-10T18:05:00.000Z', V = { 7: ['Campo', 36.1, -86.8, 45, Array(144).fill(2), Array(144).fill(5)] }, g = (w) => ({ uni: { '2027-04-10T18': { 7: w }, '2027-04-10T23': { 7: w } } });
  assert.deepEqual(contraDe('7', ini, g(-9), V), { valor: -11, fuera: -9, normal: 2 }); assert.equal(contraDe('7', '2027-04-10T23:05:00.000Z', g(-9), V).valor, -14); assert.equal(contraDe('8', ini, g(-9), V), null); assert.equal(contraDe('7', ini, {}, V), null); assert.equal(contraDe('7', '2027-09-10T18:05:00.000Z', { uni: { '2027-09-10T18': { 7: 1 } } }, V), null);
  const T5 = new Date('2027-04-10T10:00:00Z'), ev = (sede, neutralSite = false) => ({ id: '50', date: '2027-04-10T18:05Z', season: { type: 2 }, status: { type: { state: 'pre' } }, competitions: [{ neutralSite, venue: { fullName: sede }, competitors: [{ homeAway: 'home', team: { id: '126', displayName: 'Texas Longhorns' } }, { homeAway: 'away', team: { id: '2', displayName: 'Baylor Bears' } }] }] });
  const red5 = (e) => async (u) => ({ ok: true, json: async () => (u.includes('college-baseball/scoreboard') ? { events: [e] } : u.includes('scoreboard') ? { events: [] } : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: 12.5 }] } : {}) });
  const L = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), M = [];
  const con = async (k, w, e, l = L()) => { process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: {}, uni: { '2027-04-10T18': { 126: w } } })); const n = await (await import(`../src/beisbol-tiempo.mjs?contra${k}`)).avisar(l, { ahora: T5, f: red5(e), enviar: async (t) => { M.push(t); return true; }, id: () => 12, sinc: () => {}, log: () => {}, pausa: () => false }); delete process.env.GFS_CAMPOS; return n; };
  const l = L(), S = 'UFCU Disch-Falk Field'; assert.equal(await con(1, 0, ev(S)), 0); assert.equal(await con(2, -15, ev('Otro sitio')), 0); assert.equal(await con(3, -15, ev(S, true)), 0); assert.equal(await con(4, -15, ev(S), l), 1); assert.equal(await con(5, -15, ev(S), l), 0); assert.equal(await con(6, -15, ev(null)), 1);
  const t = M[0]; assert.ok(/VIENTO EN CONTRA/.test(t) && /MENOS de 13,5 carreras/.test(t) && t.includes('1,58') && /en contra del bateador a unos 24 km\/h/.test(t) && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = leer(l, 3000)[0]; assert.equal(especialistaDe(r), 'BEISBOL_CONTRA'); assert.ok(r.importe > 0); assert.equal(r.resolver.lado, undefined); assert.equal(pausaManual('BEISBOL_CONTRA', {}), null);
  assert.equal(await con(7, -15, ev(S), (() => { const x = L(); fs.mkdirSync(path.join(x, 'dias'), { recursive: true }); return x; })()), 1);
});

test('viento y frío a medias en el universitario: la suma llega al corte → Menos, y no repite con el frío raro ni con el viento en contra', async () => {
  const { sumaDe } = await import('../src/beisbol-tiempo.mjs'), ini = '2027-04-10T18:05:00.000Z', N = (x) => Array(144).fill(x), V = { 7: ['Campo', 36.1, -86.8, 45, N(2), N(5), N(20), N(18)] }, g = (w, t) => ({ uni: { '2027-04-10T18': { 7: w } }, uniT: { '2027-04-10T18': { 7: t } } });
  const s = sumaDe('7', ini, g(-4, 16.1), V); assert.ok(Math.abs(s.valor + 1.1) < 1e-9); assert.equal(s.fuera, -4); assert.equal(sumaDe('7', ini, { uni: g(-4, 16).uni }, V), null); assert.equal(sumaDe('8', ini, g(-4, 16), V), null);
  const real = JSON.parse(fs.readFileSync(new URL('../src/beisbol-uni-viento.json', import.meta.url), 'utf8')); assert.ok(Object.values(real).every((c) => c.length === 8 && c.slice(4).every((x) => x.length === 144 && x.every(Number.isFinite))));
  const T6 = new Date('2027-04-10T10:00:00Z'), e = { id: '60', date: '2027-04-10T18:05Z', season: { type: 2 }, status: { type: { state: 'pre' } }, competitions: [{ neutralSite: false, venue: { fullName: 'UFCU Disch-Falk Field' }, competitors: [{ homeAway: 'home', team: { id: '126', displayName: 'Texas Longhorns' } }, { homeAway: 'away', team: { id: '2', displayName: 'Baylor Bears' } }] }] };
  const red6 = async (u) => ({ ok: true, json: async () => (u.includes('college-baseball/scoreboard') ? { events: [e] } : u.includes('scoreboard') ? { events: [] } : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: 12.5 }] } : {}) });
  const nv = real[126][4][60], nt = real[126][6][60], M = [], L = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beis-'));
  const con = async (k, dv, dt, l = L()) => { process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: {}, uni: { '2027-04-10T18': { 126: nv + dv } }, uniT: { '2027-04-10T18': { 126: nt + dt } } })); const n = await (await import(`../src/beisbol-tiempo.mjs?suma${k}`)).avisar(l, { ahora: T6, f: red6, enviar: async (t) => { M.push(t); return true; }, id: () => 13, sinc: () => {}, log: () => {}, pausa: () => false }); delete process.env.GFS_CAMPOS; return n; };
  const l = L(); assert.equal(await con(1, -5, -3), 0); assert.equal(await con(2, 4, -6), 0); assert.equal(await con(3, -7, -5, l), 1); assert.equal(await con(4, -7, -5, l), 0); assert.equal(await con(5, -12, -5, l), 0);
  const t = M[0]; assert.ok(!/por la mañana/.test(t)); assert.ok(/VIENTO Y FRÍO/.test(t) && /MENOS de 14,5 carreras/.test(t) && t.includes('1,48') && /5 menos de lo normal/.test(t) && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = leer(l, 3000)[0]; assert.equal(especialistaDe(r), 'BEISBOL_SUMA'); assert.ok(r.importe > 0); assert.equal(pausaManual('BEISBOL_SUMA', {}), null);
  { const x = L(); process.env.GFS_CAMPOS = path.join(x, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: {}, uni: { '2027-04-10T18': { 126: nv - 7 } }, uniT: { '2027-04-10T18': { 126: nt - 5 } } })); const n = async (k, h) => (await import(`../src/beisbol-tiempo.mjs?antes${k}`)).avisar(L(), { ahora: new Date(h), f: red6, enviar: async (x) => { assert.ok(/míralo otra vez por la mañana/.test(x) && /MAÑANA/.test(x), x); return true; }, id: () => 14, sinc: () => {}, log: () => {}, pausa: () => false });
    assert.equal(await n(1, '2027-04-09T18:30:00Z'), 1); assert.equal(await n(2, '2027-04-09T08:30:00Z'), 0); delete process.env.GFS_CAMPOS; }   // la tarde anterior ya avisa
  M.length = 0; assert.equal(await con(6, -12, -5), 1); assert.ok(/VIENTO EN CONTRA/.test(M[0]));   // las dos a la vez: un solo aviso
});

test('fórmula de la línea alta: la cuenta congelada, sin viento cuenta 0 y nace en papel', () => {
  assert.ok(Math.abs(formulaDe(12.8, 0, 0) + 0.1448) < 1e-9); assert.ok(Math.abs(formulaDe(14.8, 0) - (-0.1448 - 0.8794)) < 1e-9); assert.ok(formulaDe(14.5, 0, null) > REGLAS.formula.corte && formulaDe(15, 0, null) < REGLAS.formula.corte);
  assert.ok(Math.abs(formulaDe(12.8, -5, -10) - (-0.1448 - 0.5422 - 1.3194)) < 1e-9); assert.equal(formulaDe(12.8, 0, -50), formulaDe(12.8, 0, -20));
  assert.ok(pausaManual('BEISBOL_FORMULA', {})); const a = preparar({ clave: 'formula', id: '9', total: 15, inicio: '2027-02-27T18:05:00Z', local: 'L', visitante: 'V', ciudad: 'X', dato: -1.2 });
  const t = texto(a, 50, 1, +T); assert.match(t, /MENOS de 16,5/); assert.ok(!/undefined|NaN|null/.test(t), t);
});
test('fórmula de la línea alta de principio a fin: en papel no manda nada ni calla a las otras; línea normal, nada', async () => {
  const ini = '2027-02-27T18:05:00.000Z', n = normalDe(36.1, -86.8, ini), d = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')); let enviados = 0;
  const red = (total) => async (u) => ({ ok: true, json: async () => (u.includes('college-baseball/scoreboard') ? { events: [ev('70', 2, { fullName: 'Campo', address: { city: 'Nashville', state: 'TN' } }, [])] } : u.includes('scoreboard') ? { events: [] }
    : u.includes('geocoding') ? { results: [{ admin1: 'Tennessee', latitude: 36.1, longitude: -86.8 }] } : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: total, underOdds: -115, open: { total: { american: '16' }, under: { american: '-110' } } }] } : {}) });
  const con = async (k, total, sobra, pausa, l = fs.mkdtempSync(path.join(d, 'x'))) => { process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify({ horas: Object.fromEntries([...Array(72)].map((_, i) => [new Date(hora0 + i * 3600e3).toISOString().slice(0, 13), Array(400).fill(n + sobra)])) })); enviados = 0;
    await (await import(`../src/beisbol-tiempo.mjs?formula${k}`)).avisar(l, { ahora: T, f: red(total), enviar: async () => { enviados++; return true; }, id: () => 1, sinc: () => {}, log: () => {}, pausa }); delete process.env.GFS_CAMPOS; return leer(l, 3000); };
  const papel = (e) => pausaManual(e, {});
  assert.equal((await con(1, 13, 0, papel)).length, 0);
  const r = await con(2, 15.5, 0, papel); assert.equal(r.length, 1); assert.equal(especialistaDe(r[0]), 'BEISBOL_FORMULA'); assert.equal(r[0].papel, true); assert.equal(r[0].importe, 0); assert.equal(enviados, 0);
  assert.equal(r[0].resolver.total, 15.5); assert.equal(r[0].resolver.viento, null); assert.deepEqual(r[0].resolver.casas[0], ['DraftKings', 15.5, -115, '16', '-110']);
  const dos = await con(3, 15.5, -9, papel); assert.equal(enviados, 1); assert.deepEqual(dos.map(especialistaDe).sort(), ['BEISBOL_FORMULA', 'BEISBOL_RARO']);   // el frío raro avisa igual
  await con(4, 15.5, -9, () => false); assert.equal(enviados, 1);   // si un día está aprobada, un solo aviso por partido
});
test('pretemporada de la MLB: línea, temperatura y viento en una cuenta → Menos con dinero; línea normal, otro campo o temporada regular, nada', async () => {
  const { primaveraDe, campoPrimavera } = await import('../src/beisbol-tiempo.mjs'), V = JSON.parse(fs.readFileSync(new URL('../src/beisbol-primavera.json', import.meta.url), 'utf8')), c = campoPrimavera('Surprise Stadium');
  assert.equal(c, '2603'); assert.equal(campoPrimavera('Hammond Stadium'), campoPrimavera('Lee Health Sports Complex')); assert.equal(campoPrimavera('Fenway Park'), null); assert.equal(campoPrimavera(''), null);
  const T3 = new Date('2027-03-08T14:00:00Z'), ini = '2027-03-08T20:05:00.000Z', d = 67 - V.dia0, nv = V.campos[c][4][d], nt = V.campos[c][5][d], G = (dv, dt) => ({ horas: {}, prim: { '2027-03-08T20': { [c]: [nt + dt, nv + dv] } } });
  assert.ok(Math.abs(primaveraDe(c, ini, G(0, 0)).con(V.centro) + 0.1448) < 1e-9); assert.ok(Math.abs(primaveraDe(c, ini, G(-10, -5)).con(V.centro + 1) - (-0.1448 - 0.4397 - 0.5422 - 1.3194)) < 1e-9); assert.equal(primaveraDe(c, ini, { horas: {} }), null); assert.equal(primaveraDe(c, '2027-07-08T20:05:00.000Z', G(0, 0)), null);
  const con = async (k, dv, dt, total, o = {}) => { const l = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')), M = []; process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify(G(dv, dt)));
    const e = { id: '80', date: '2027-03-08T20:05Z', season: { type: o.tipo ?? 1 }, status: { type: { state: 'pre' } }, competitions: [{ venue: { fullName: o.sede || 'Surprise Stadium' }, odds: [{ provider: { name: 'DraftKings' }, overUnder: total }], competitors: [{ homeAway: 'home', team: { id: '1', displayName: 'Kansas City Royals' } }, { homeAway: 'away', team: { id: '2', displayName: 'Texas Rangers' } }] }] };
    await (await import(`../src/beisbol-tiempo.mjs?prim${k}`)).avisar(l, { ahora: T3, f: async (u) => ({ ok: true, json: async () => (u.includes('/mlb/scoreboard') ? { events: [e] } : u.includes('scoreboard') ? { events: [] } : {}) }), enviar: async (t) => { M.push(t); return true; }, id: () => 21, sinc: () => {}, log: () => {}, pausa: (x) => pausaManual(x, {}) }); delete process.env.GFS_CAMPOS; return [M, leer(l, 3000)]; };
  assert.equal((await con(1, 0, 0, 10))[0].length, 0); assert.equal((await con(2, -8, -3, 10.5, { tipo: 2 }))[0].length, 0); assert.equal((await con(3, -8, -3, 10.5, { sede: 'Otro Campo' }))[0].length, 0); assert.equal((await con(4, -8, -3, null))[0].length, 0);
  const [M, R] = await con(5, -8, -3, 10.5); assert.equal(M.length, 1); assert.ok(/PRETEMPORADA DE LA MLB/.test(M[0]) && /MENOS de 11,5 carreras/.test(M[0]) && M[0].includes('1,64') && !/undefined|NaN|null/.test(M[0]), M[0]); assert.ok(M[0].length < 4096);
  const r = R.find((x) => especialistaDe(x) === 'BEISBOL_PRIMAVERA'); assert.ok(r.importe > 0 && !r.papel); assert.equal(pausaManual('BEISBOL_PRIMAVERA', {}), null);
  const J = (p) => async () => ({ ok: true, json: async () => ({ header: { competitions: [{ status: { period: p, type: { completed: true, name: 'STATUS_FINAL' } }, competitors: [{ homeAway: 'home', score: '4' }, { homeAway: 'away', score: '3' }] }] } }) });
  assert.equal((await resultado(r, J(9))).estado, 'ganada'); assert.equal((await resultado(r, J(6))).estado, 'nula'); if (process.env.VER) console.log(M[0]);
});
test('universitario sin línea en ESPN: avisa a 14 h o menos con «la línea normal + 2», la apunta cuando sale y no liquida a ciegas', async () => {
  const { preparar, texto, ficha, conLinea, buscar, SIN_LINEA } = await import('../src/beisbol-tiempo.mjs'), { resultado } = await import('../src/liquidador.mjs');
  const p = { clave: 'raro', id: '5', inicio: '2027-02-27T19:00:00Z', local: 'Vanderbilt Commodores', visitante: 'Texas A&M Aggies', ciudad: 'Nashville, Tennessee', total: null, sobra: -9, dato: 3 }, ah = new Date('2027-02-27T10:00:00Z');
  const a = preparar(p), t = texto(a, 50, 1, +ah); assert.ok(/MENOS de la línea normal \+ 2 carreras/.test(t) && /Si es|si es 12,5, apuesta Menos de 14,5/.test(t) && !/undefined|NaN|null/.test(t), t); assert.ok(t.length < 4096);
  const r = JSON.parse(JSON.stringify(ficha(a, 50, ah))); assert.equal(r.resolver.linea, null); assert.deepEqual(r.resolver.puntos, [2, 1, 0]);
  const J = (h, v, pc) => async () => ({ ok: true, json: async () => ({ ...(pc ? { pickcenter: pc } : {}), header: { competitions: [{ status: { type: { completed: true, name: 'STATUS_FINAL' }, period: 9 }, competitors: [{ homeAway: 'home', score: String(h) }, { homeAway: 'away', score: String(v) }] }] } }) });
  assert.equal(await resultado(structuredClone(r), J(5, 4)), null);                       // sin línea no inventa un resultado
  const q = structuredClone(r), x = await resultado(q, J(5, 4, [{ provider: { name: 'DraftKings' }, overUnder: 12.5 }])); assert.equal(x.estado, 'ganada'); assert.equal(q.resolver.linea, 14.5); assert.match(q.seleccion, /Menos de 14,5 carreras/);
  const c = conLinea(structuredClone(r), 11); assert.equal(c.resolver.linea, 12.5); assert.deepEqual(c.resolver.otras, [11.5, 10.5]);
  assert.ok(!SIN_LINEA.has('primavera') && !SIN_LINEA.has('formula') && !SIN_LINEA.has('calor')); assert.equal(typeof buscar, 'function');
});
test('MLB campo propio: cuenta congelada, solo en papel, no molesta a los demás y se deja si la línea ya ha bajado', async () => {
  const { propioDe, campoPropio } = await import('../src/beisbol-tiempo.mjs'), J = JSON.parse(fs.readFileSync(new URL('../src/beisbol-mlb-propio.json', import.meta.url), 'utf8')), c = J.campos['3'], n = c.normal_mes_TempF_u_v[4], h = '2027-04-10T23';
  assert.equal(campoPropio('Fenway Park'), '3'); for (const x of ['Oracle Park', 'Truist Park', 'Rate Field', 'Angel Stadium']) assert.ok(campoPropio(x), x); assert.equal(campoPropio('Tropicana Field'), null);
  const G = (dt, du, dv) => ({ horas: {}, mlb: {}, propio: { [h]: { 3: [n[0] + dt, n[1] + du, n[2] + dv] } } }), v = propioDe('3', '2027-04-10T23:05:00Z', G(0, 0, 0)); assert.ok(Math.abs(v.valor - J.comunes[0]) < 1e-9);
  const az = Math.PI / 4, dw = -10 * Math.sin(az) - 10 * Math.cos(az), w = propioDe('3', '2027-04-10T23:05:00Z', G(-15, -10, -10)), e = J.comunes[0] + J.comunes[1] * dw / 5 + J.comunes[2] * -1.5 + J.comunes[3] * dw * -15 / 50 - 2 * c.coef_u - 2 * c.coef_v - 1.5 * c.coef_t; assert.ok(Math.abs(w.valor - e) < 1e-9); assert.ok(w.valor < J.corte_menos);
  assert.match(pausaManual('BEISBOL_PROPIO', {}), /papel/);
  const evm = { id: '41', date: '2027-04-10T23:05Z', season: { type: 2 }, status: { type: { state: 'pre' } }, competitions: [{ venue: { fullName: 'Fenway Park' }, competitors: [{ homeAway: 'home', team: { id: '2', displayName: 'Boston Red Sox' } }, { homeAway: 'away', team: { id: '3', displayName: 'New York Yankees' } }] }] };
  const f = (ap) => async (u) => ({ ok: true, json: async () => (u.includes('/mlb/scoreboard') ? { events: [evm] } : u.includes('scoreboard') ? { events: [] } : u.includes('/odds') ? { items: [{ provider: { name: 'DraftKings' }, overUnder: 9, open: { total: { american: String(ap) } } }] } : { hourly: { time: [], temperature_2m_previous_day1: [], wind_speed_10m_previous_day1: [], wind_direction_10m_previous_day1: [] } }) });
  const va = async (k, ap) => { const l = fs.mkdtempSync(path.join(os.tmpdir(), 'beis-')); process.env.GFS_CAMPOS = path.join(l, 'gfs.json'); fs.writeFileSync(process.env.GFS_CAMPOS, JSON.stringify(G(-15, -10, -10))); let n9 = 0; await (await import(`../src/beisbol-tiempo.mjs?propio${k}`)).avisar(l, { ahora: new Date('2027-04-10T10:00:00Z'), f: f(ap), enviar: async () => { n9++; return true; }, id: () => 1, sinc: () => {}, log: () => {}, pausa: (x) => x === 'BEISBOL_PROPIO' }); delete process.env.GFS_CAMPOS; return [n9, leer(l, 3000)]; };
  const [a, L1] = await va(1, 9); assert.equal(a, 0); assert.equal(L1.length, 1); assert.equal(especialistaDe(L1[0]), 'BEISBOL_PROPIO'); assert.ok(L1[0].papel && L1[0].resolver.linea === 10.5 && L1[0].resolver.apertura === 9);
  const [, L2] = await va(2, 9.5); assert.equal(L2.length, 0);
});
test('dónde apostar: en el béisbol se comparan las dos casas, con la línea buena según sea «Más» o «Menos»', () => {
  const p = { id: '1', inicio: '2027-04-10T23:05:00Z', local: 'A', visitante: 'B', ciudad: 'X', total: 9, sobra: 9, dato: 88, grados: 31, normal: 2 }, ah = Date.parse('2027-04-10T10:00:00Z');
  const c = texto(preparar({ ...p, clave: 'calor' }), 50, 1, ah), r = texto(preparar({ ...p, clave: 'contra', dato: -9 }), 50, 1, ah);
  assert.match(c, /empezando por Betfair\. Quédate con la línea más baja/); assert.match(r, /suele pagar menos en este deporte/); assert.match(texto(preparar({ ...p, clave: 'propio' }), 50, 1, ah), /\(la de apuestas deportivas\)\. Quédate con la línea más alta/); assert.ok(c.length < 4096 && r.length < 4096);
});
