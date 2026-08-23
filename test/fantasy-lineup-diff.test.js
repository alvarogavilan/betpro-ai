import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCurrentLineup,
  serializeCurrentLineup,
  parseCurrentLineupCookie,
  buildLineupDiff,
  addLineupDiffToPlan
} from '../src/fantasy/fantasy-lineup-diff.js';

function rawLineup() {
  return {
    formation: {
      tacticalFormation: '4-3-3',
      goalkeeper: [{ playerMaster: { id: '1', nickname: 'Portero' } }],
      defender: [2, 3, 4, 5].map(id => ({ playerMaster: { id: String(id), name: `Def ${id}` } })),
      midfield: [6, 7, 8].map(id => ({ playerMaster: { id: String(id), name: `Med ${id}` } })),
      striker: [9, 10, 11].map(id => ({ playerMaster: { id: String(id), name: `Del ${id}` } }))
    }
  };
}

test('normalizes the verified 2026/27 lineup formation shape', () => {
  const result = normalizeCurrentLineup(rawLineup());
  assert.equal(result.available, true);
  assert.equal(result.complete, true);
  assert.equal(result.formation, '4-3-3');
  assert.equal(result.players.length, 11);
  assert.equal(result.players[0].name, 'Portero');
  assert.equal(result.players[5].position, 'MID');
});

test('deduplicates aliases if upstream exposes midfield/midfielder or striker/forward together', () => {
  const raw = rawLineup();
  raw.formation.midfielder = raw.formation.midfield;
  raw.formation.forward = raw.formation.striker;
  const result = normalizeCurrentLineup(raw);
  assert.equal(result.players.length, 11);
});

test('serializes only formation and player ids into the short-lived cookie', () => {
  const serialized = serializeCurrentLineup(rawLineup());
  const decoded = JSON.parse(decodeURIComponent(serialized));
  assert.deepEqual(Object.keys(decoded).sort(), ['f', 'p']);
  assert.equal(decoded.p.length, 11);
  assert.ok(!serialized.includes('Portero'));
  const parsed = parseCurrentLineupCookie(serialized);
  assert.equal(parsed.complete, true);
  assert.equal(parsed.formation, '4-3-3');
});

test('computes exact enters and exits by player id', () => {
  const current = parseCurrentLineupCookie(serializeCurrentLineup(rawLineup()));
  const recommended = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map(id => ({ id: String(id), name: `Jugador ${id}` }));
  const squad = [...recommended, { id: '11', name: 'Sale Once' }];
  const diff = buildLineupDiff(current, recommended, squad);
  assert.equal(diff.changed, true);
  assert.deepEqual(diff.exits.map(player => player.id), ['11']);
  assert.deepEqual(diff.enters.map(player => player.id), ['12']);
  assert.equal(diff.exits[0].name, 'Sale Once');
});

test('reports an exact match and adds a visible keep-XI priority', () => {
  const current = parseCurrentLineupCookie(serializeCurrentLineup(rawLineup()));
  const recommended = Array.from({ length: 11 }, (_, index) => ({ id: String(index + 1), name: `Jugador ${index + 1}` }));
  const plan = {
    lineup: { ok: true, lineup: recommended },
    priorities: [{ priority: 1, action: 'BUY', player: 'Mercado' }, { priority: 2, action: 'SET_LINEUP' }]
  };
  const result = addLineupDiffToPlan(plan, current, recommended);
  assert.equal(result.lineupDiff.exactSame, true);
  assert.ok(result.priorities.some(item => item.action === 'MANTENER XI'));
  assert.deepEqual(result.priorities.map(item => item.priority), [1, 2, 3]);
});

test('adds explicit SALE DEL XI and ENTRA AL XI immediately before SET_LINEUP', () => {
  const current = parseCurrentLineupCookie(serializeCurrentLineup(rawLineup()));
  const recommended = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map(id => ({ id: String(id), name: id === 12 ? 'Fichaje Ideal' : `Jugador ${id}` }));
  const squad = [...recommended, { id: '11', name: 'Suplente Recomendado' }];
  const plan = {
    lineup: { ok: true, lineup: recommended },
    priorities: [{ priority: 1, action: 'BUY' }, { priority: 2, action: 'SET_LINEUP' }]
  };
  const result = addLineupDiffToPlan(plan, current, squad);
  assert.deepEqual(result.priorities.map(item => item.action), ['BUY', 'SALE DEL XI', 'ENTRA AL XI', 'SET_LINEUP']);
  assert.equal(result.priorities[1].player, 'Suplente Recomendado');
  assert.equal(result.priorities[2].player, 'Fichaje Ideal');
});

test('warns explicitly when LALIGA returns an incomplete current XI without inventing missing players', () => {
  const raw = rawLineup();
  raw.formation.striker = raw.formation.striker.slice(0, 1);
  const current = parseCurrentLineupCookie(serializeCurrentLineup(raw));
  const recommended = Array.from({ length: 11 }, (_, index) => ({ id: String(index + 1), name: `Jugador ${index + 1}` }));
  const plan = { lineup: { ok: true, lineup: recommended }, priorities: [{ priority: 1, action: 'SET_LINEUP' }] };
  const result = addLineupDiffToPlan(plan, current, recommended);
  assert.equal(result.lineupDiff.currentComplete, false);
  assert.equal(result.lineupDiff.currentCount, 9);
  const warning = result.priorities.find(item => item.action === 'XI ACTUAL INCOMPLETO');
  assert.ok(warning);
  assert.match(warning.reason, /9\/11/);
  assert.match(warning.reason, /No se inventan/);
});

test('fails closed when current lineup is missing instead of inventing changes', () => {
  const result = buildLineupDiff(parseCurrentLineupCookie(''), [{ id: '1', name: 'A' }], []);
  assert.equal(result.available, false);
  assert.equal(result.enters.length, 0);
  assert.equal(result.exits.length, 0);
});
