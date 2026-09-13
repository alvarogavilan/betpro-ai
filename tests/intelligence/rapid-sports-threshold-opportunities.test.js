import test from 'node:test';
import assert from 'node:assert/strict';
import { esportsEvidence, tableTennisEvidence, splitEval } from '../../src/intelligence/rapid-sports-threshold-opportunities.js';

// 2026-09-13 (explicit CEO request: "tampoco veo esport ni tenis de mesa"): esportsEvidence()
// used to hard-require event.format==='EA_FC_QUICK', silently discarding CS2/LOL/DOTA/VALORANT
// candidates even once the provider-catalog rotation fix started actually fetching them. These
// tests lock in that every correctly-classified real format now gets the same real
// settled-history evidence groups, and that an unclassified ('UNKNOWN') format is still rejected
// outright rather than guessed.

function settledRow(format, competition, home, away, total) {
  return { format, competition, home: { name: home }, away: { name: away }, score: { total } };
}

test('esportsEvidence builds real evidence groups for CS2, not just EA_FC_QUICK', () => {
  const history = [
    settledRow('CS2', 'ESL Pro League', 'Alpha', 'Beta', 26),
    settledRow('CS2', 'ESL Pro League', 'Alpha', 'Gamma', 24),
    settledRow('CS2', 'ESL Pro League', 'Beta', 'Gamma', 28),
    settledRow('EA_FC_QUICK', 'ESL Pro League', 'Alpha', 'Beta', 5) // different format, must not leak in
  ];
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const market = { line: 25.5, selection: 'over' };
  const groups = esportsEvidence(history, event, market, {});
  assert.equal(groups.length, 4);
  assert.equal(groups[0].scope, 'COMPETITION_FORMAT');
  assert.equal(groups[0].key, 'esports|CS2|ESL Pro League|25.5|OVER');
  assert.equal(groups[0].samples, 3, 'the EA_FC_QUICK row must never be counted in a CS2 evidence group');
});

test('esportsEvidence still works for EA_FC_QUICK exactly as before (no regression)', () => {
  const history = [
    settledRow('EA_FC_QUICK', 'GT League', 'Player1', 'Player2', 5),
    settledRow('EA_FC_QUICK', 'GT League', 'Player1', 'Player3', 6)
  ];
  const event = { format: 'EA_FC_QUICK', competition: 'GT League', home: { name: 'Player1' }, away: { name: 'Player2' } };
  const market = { line: 4.5, selection: 'Over' };
  const groups = esportsEvidence(history, event, market, {});
  assert.equal(groups.length, 4);
  assert.equal(groups[0].key, 'esports|EA_FC_QUICK|GT League|4.5|OVER');
  assert.equal(groups[0].samples, 2);
});

test('esportsEvidence rejects an unclassified (UNKNOWN) format outright, never guesses', () => {
  const history = [settledRow('UNKNOWN', 'Some League', 'A', 'B', 10)];
  const event = { format: 'UNKNOWN', competition: 'Some League', home: { name: 'A' }, away: { name: 'B' } };
  const market = { line: 9.5, selection: 'over' };
  assert.deepEqual(esportsEvidence(history, event, market, {}), []);
});

test('esportsEvidence rejects a missing/blank format the same as UNKNOWN', () => {
  const history = [settledRow('LOL', 'LEC', 'A', 'B', 40)];
  const event = { format: '', competition: 'LEC', home: { name: 'A' }, away: { name: 'B' } };
  const market = { line: 35.5, selection: 'over' };
  assert.deepEqual(esportsEvidence(history, event, market, {}), []);
});

test('esportsEvidence keeps requiring a real line and over/under selection', () => {
  const event = { format: 'DOTA', competition: 'Comp', home: { name: 'A' }, away: { name: 'B' } };
  assert.deepEqual(esportsEvidence([], event, { line: null, selection: 'over' }, {}), []);
  assert.deepEqual(esportsEvidence([], event, { line: 10.5, selection: 'yes' }, {}), []);
});

test('tableTennisEvidence is unaffected by the esports format generalization', () => {
  const history = [{ format: 'TT_CUP', competition: 'Liga', home: { name: 'X' }, away: { name: 'Y' }, score: { home: 3, away: 1 } }];
  const event = { format: 'TT_CUP', competition: 'Liga', home: { name: 'X' }, away: { name: 'Y' } };
  const market = { marketName: 'Match Winner', selection: 'home' };
  const groups = tableTennisEvidence(history, event, market, {});
  assert.equal(groups.length, 3);
});
