import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_SLUG_BY_ID,
  CACHE_TTL_SECONDS,
  FAILURE_CACHE_TTL_SECONDS,
  MAX_CONCURRENT_REQUESTS,
  normalizePlayerName,
  parseStartingProbabilityPage,
  matchStartingProbability
} from '../src/fantasy/fantasy-starting-probability.js';
import { deriveExpectedPoints } from '../src/fantasy/fantasy-manager-engine.js';

const html = `
<div class="jugador_101 jugador tipo_lista activo" data-nombre="isco" data-probabilidad="88%" data-valor-laliga-fantasy="10000000">
  <span class="nombre">Isco</span>
</div>
<div class="jugador_102 jugador tipo_lista activo" data-nombre="pablo-fornals" data-probabilidad="74%" data-valor-laliga-fantasy="8000000">
  <span class="nombre">Pablo Fornals</span>
</div>`;

test('uses a bounded cached external starter source', () => {
  assert.equal(CACHE_TTL_SECONDS, 21600);
  assert.equal(FAILURE_CACHE_TTL_SECONDS, 300);
  assert.equal(MAX_CONCURRENT_REQUESTS, 4);
  assert.equal(TEAM_SLUG_BY_ID['5'], 'betis');
});

test('normalizes accents and punctuation for conservative identity matching', () => {
  assert.equal(normalizePlayerName('Ísco Alarcón'), 'isco alarcon');
});

test('parses probability and market value from a team page', () => {
  const players = parseStartingProbabilityPage(html);
  assert.equal(players.length, 2);
  assert.equal(players[0].name, 'Isco');
  assert.equal(players[0].probability, 88);
  assert.equal(players[0].marketValue, 10000000);
});

test('matches an exact player and converts percent to engine probability', () => {
  const candidates = parseStartingProbabilityPage(html);
  const match = matchStartingProbability({ id: 'p1', name: 'Isco', teamId: '5', marketValue: 10 }, candidates);
  assert.equal(match.probabilityPct, 88);
  assert.equal(match.startProbability, 0.88);
  assert.equal(match.sourceName, 'FutbolFantasy');
});

test('does not assign a probability when identity remains ambiguous', () => {
  const candidates = [
    { name: 'J Garcia', slug: 'j-garcia-a', probability: 90, marketValue: 5000000, sourceUrl: 'a' },
    { name: 'J Garcia', slug: 'j-garcia-b', probability: 20, marketValue: 5000000, sourceUrl: 'b' }
  ];
  const match = matchStartingProbability({ name: 'J Garcia', teamId: '5', marketValue: 5 }, candidates);
  assert.equal(match, null);
});

test('uses unique market value only as a final fallback', () => {
  const candidates = parseStartingProbabilityPage(html);
  const match = matchStartingProbability({ name: 'Nombre Distinto', teamId: '5', marketValue: 8 }, candidates);
  assert.equal(match.probabilityPct, 74);
});

test('starter probability materially changes projected points', () => {
  const likelyStarter = deriveExpectedPoints({ averagePoints: 7, last5Avg: 8, startProbability: 0.9 });
  const unlikelyStarter = deriveExpectedPoints({ averagePoints: 7, last5Avg: 8, startProbability: 0.2 });
  assert.ok(likelyStarter > unlikelyStarter);
});

test('malformed source markup is ignored instead of fabricating a probability', () => {
  assert.deepEqual(parseStartingProbabilityPage('<div data-probabilidad="999%">Nope</div>'), []);
});
