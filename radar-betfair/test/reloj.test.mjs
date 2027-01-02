import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TAREAS, instante, toca, vuelta } from '../src/reloj.mjs';
const run = (t, status = 'completed') => ({ status, created_at: t }), T = (s) => Date.parse(s);
test('hora de España en invierno y en verano', () => {
  assert.equal(new Date(instante(T('2026-12-29T10:00:20Z'), '08:25').t).toISOString(), '2026-12-29T07:25:00.000Z');
  assert.equal(new Date(instante(T('2027-07-10T22:30:00Z'), '08:25').t).toISOString(), '2027-07-11T06:25:00.000Z');   // allí ya es día 11
});
test('a su hora: una vez, y se recupera si se perdió', () => {
  const R = { w: 'x', horas: ['12:07', '18:07'] };
  assert.equal(toca(R, [run('2026-12-28T17:10:00Z')], T('2026-12-29T11:00:00Z')), null); assert.match(toca(R, [run('2026-12-28T17:10:00Z')], T('2026-12-29T11:08:00Z')), /12:07/);
  assert.equal(toca(R, [run('2026-12-29T11:09:00Z')], T('2026-12-29T11:20:00Z')), null); assert.match(toca(R, [run('2026-12-29T11:09:00Z')], T('2026-12-29T19:00:00Z')), /18:07/);
  assert.equal(toca(R, [run('2026-12-28T17:10:00Z')], T('2026-12-30T00:30:00Z')), null); assert.equal(toca(R, [run('2026-12-29T10:00:00Z', 'in_progress')], T('2026-12-29T11:10:00Z')), null);
  const M = { w: 'x', horas: ['10:17'], dia: 1 }; assert.equal(toca(M, [], T('2026-12-29T11:00:00Z')), null); assert.ok(toca(M, [run('2026-12-01T11:00:00Z')], T('2027-01-01T09:30:00Z')));
});
test('siempre en marcha, cada dos horas, meses y horario', () => {
  const S = TAREAS.find((x) => x.w === 'ncaab-arbitros-papel'), B = TAREAS.find((x) => x.w === 'beisbol-tiempo');
  assert.ok(toca(S, [run('2026-12-29T04:00:00Z')], T('2026-12-29T17:00:00Z'))); assert.equal(toca(S, [run('2026-12-29T16:58:00Z')], T('2026-12-29T17:00:00Z')), null);
  assert.equal(toca(S, [run('2026-12-29T16:00:00Z', 'queued')], T('2026-12-29T17:00:00Z')), null); assert.equal(toca(S, [], T('2026-12-29T10:00:00Z')), null); assert.equal(toca(S, [], T('2027-06-29T17:00:00Z')), null);
  assert.equal(toca(B, [], T('2026-12-29T10:00:00Z')), null); assert.ok(toca(B, [run('2027-04-10T08:00:00Z')], T('2027-04-10T10:01:00Z'))); assert.equal(toca(B, [run('2027-04-10T09:00:00Z')], T('2027-04-10T10:01:00Z')), null);
});
test('todas las tareas existen y se pueden lanzar; un fallo no para a las demás', async () => {
  for (const x of TAREAS) assert.match(fs.readFileSync(new URL(`../../.github/workflows/${x.w}.yml`, import.meta.url), 'utf8'), /workflow_dispatch/, x.w);
  const L = []; const f = async (u, o = {}) => { if (u.includes('picks-gratis')) throw new Error('caído'); if (o.method === 'POST') { L.push([u.match(/workflows\/(.+?)\.yml/)[1], JSON.parse(o.body)]); return { ok: true }; } return { ok: true, json: async () => ({ workflow_runs: [] }) }; };
  await vuelta({ repo: 'a/b', token: 'x', ahora: T('2026-12-29T17:10:00Z'), f, log: () => {} });
  assert.ok(L.some(([w, b]) => w === 'directo-futbol' && b.ref === 'main' && b.inputs.duracion === '350')); assert.ok(L.some(([w]) => w === 'ncaab-arbitros-papel')); assert.ok(!L.some(([w]) => w === 'comite-mensual'));
});
test('una ejecución que acabó mal se repite, dos veces como mucho y con 15 minutos de respiro', () => {
  const R = { w: 'x', horas: ['18:07'] }, m = (h, c = 'failure') => ({ created_at: `2026-12-29T${h}:00Z`, status: 'completed', conclusion: c }), T = (h) => Date.parse(`2026-12-29T${h}:00Z`);
  assert.equal(toca(R, [m('17:08')], T('17:15')), null); assert.match(toca(R, [m('17:08')], T('17:30')), /repetir/); assert.equal(toca(R, [m('17:08'), m('17:30', 'success')], T('18:00')), null);
  assert.equal(toca(R, [m('17:08'), m('17:30'), m('17:50')], T('18:30')), null); assert.equal(toca(R, [m('17:08', 'cancelled')], T('18:30')), null);
});
