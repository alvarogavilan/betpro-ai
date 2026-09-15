import test from 'node:test';
import assert from 'node:assert/strict';
import { esportsEvidence, esportsHandicapEvidence, esportsMoneylineEvidence, tableTennisEvidence, splitEval } from '../../src/intelligence/rapid-sports-threshold-opportunities.js';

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

// 2026-09-15 (real CEO order: "necesitamos esos picks de todo su mercado"): esportsEvidence()
// used to only ever recognize an 'over'/'under' totals selection -- a real handicap/spread or
// match-winner (moneyline) esports market produced zero candidates no matter how much settled
// history existed. These lock in the two new market types, evaluated exactly from the selected
// side's own real settled margin (never assuming a historical row's home/away slot matches
// today's).
function scoredRow(format, competition, home, away, homeScore, awayScore) {
  return { format, competition, home: { name: home }, away: { name: away }, score: { home: homeScore, away: awayScore, total: homeScore + awayScore } };
}

test('esportsHandicapEvidence evaluates the real settled margin against the signed handicap line, HOME side', () => {
  const history = [
    scoredRow('CS2', 'ESL Pro League', 'Alpha', 'Beta', 16, 10),   // Alpha margin +6
    scoredRow('CS2', 'ESL Pro League', 'Alpha', 'Gamma', 14, 12),  // Alpha margin +2
    scoredRow('CS2', 'ESL Pro League', 'Delta', 'Alpha', 16, 10)   // Alpha (away in history) margin -6
  ];
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const market = { marketName: 'Handicap', selection: 'HOME', line: -4.5 };
  const groups = esportsHandicapEvidence(history, event, market, {});
  assert.equal(groups.length, 2);
  const playerGroup = groups.find(g => g.scope === 'COMPETITION_PLAYER_HANDICAP');
  assert.equal(playerGroup.key, 'esports_handicap|CS2|ESL Pro League|alpha|-4.5|HOME');
  assert.equal(playerGroup.samples, 3);
  // +6-4.5=+1.5 win, +2-4.5=-2.5 loss, -6-4.5=-10.5 loss -> 1/3
  assert.equal(playerGroup.hitRate, 1 / 3);
});

test('esportsHandicapEvidence flips the sign correctly for the AWAY side', () => {
  const history = [scoredRow('CS2', 'ESL Pro League', 'Alpha', 'Beta', 10, 16)]; // Beta margin +6
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const market = { marketName: 'Handicap', selection: 'AWAY', line: -4.5 };
  const groups = esportsHandicapEvidence(history, event, market, {});
  const playerGroup = groups.find(g => g.scope === 'COMPETITION_PLAYER_HANDICAP');
  // Beta's real margin here is +6 (16-10); +6-4.5=+1.5 -> win
  assert.equal(playerGroup.hitRate, 1);
});

test('esportsHandicapEvidence excludes an exact push from both numerator and denominator', () => {
  const history = [scoredRow('CS2', 'ESL Pro League', 'Alpha', 'Beta', 14, 10)]; // Alpha margin +4
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const market = { marketName: 'Handicap', selection: 'HOME', line: -4 }; // +4-4=0 exact push
  const groups = esportsHandicapEvidence(history, event, market, {});
  assert.equal(groups.find(g => g.scope === 'COMPETITION_PLAYER_HANDICAP').samples, 0);
});

test('esportsHandicapEvidence never fires for a non-spread/handicap market name', () => {
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  assert.deepEqual(esportsHandicapEvidence([], event, { marketName: 'Totals', selection: 'HOME', line: -4.5 }, {}), []);
  assert.deepEqual(esportsHandicapEvidence([], event, { marketName: 'Moneyline', selection: 'HOME', line: null }, {}), []);
});

test('esportsMoneylineEvidence evaluates a real match-winner selection, never confusing it with a handicap row', () => {
  const history = [
    scoredRow('LOL', 'LEC', 'Alpha', 'Beta', 2, 0),
    scoredRow('LOL', 'LEC', 'Beta', 'Alpha', 1, 2)
  ];
  const event = { format: 'LOL', competition: 'LEC', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const groups = esportsMoneylineEvidence(history, event, { marketName: 'Match Winner', selection: 'home', line: null }, {});
  assert.equal(groups.length, 2);
  const playerGroup = groups.find(g => g.scope === 'COMPETITION_PLAYER_ML');
  assert.equal(playerGroup.samples, 2);
  assert.equal(playerGroup.hitRate, 1); // Alpha won both real historical matches
});

test('esportsMoneylineEvidence never fires when a line is present (that is a handicap or totals row, not moneyline)', () => {
  const event = { format: 'LOL', competition: 'LEC', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  assert.deepEqual(esportsMoneylineEvidence([], event, { marketName: 'Handicap', selection: 'home', line: -1.5 }, {}), []);
});

test('esportsEvidence combines totals, handicap and moneyline groups for the same event', () => {
  const totalsHistory = [{ format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' }, score: { total: 26 } }];
  const event = { format: 'CS2', competition: 'ESL Pro League', home: { name: 'Alpha' }, away: { name: 'Beta' } };
  const totalsOnly = esportsEvidence(totalsHistory, event, { line: 25.5, selection: 'over' }, {});
  assert.equal(totalsOnly.length, 4);
  assert.equal(totalsOnly.every(g => g.scope.includes('COMPETITION')), true);
  const handicapOnly = esportsEvidence([], event, { marketName: 'Handicap', selection: 'HOME', line: -4.5 }, {});
  assert.equal(handicapOnly.length, 2);
});

test('tableTennisEvidence is unaffected by the esports format generalization', () => {
  const history = [{ format: 'TT_CUP', competition: 'Liga', home: { name: 'X' }, away: { name: 'Y' }, score: { home: 3, away: 1 } }];
  const event = { format: 'TT_CUP', competition: 'Liga', home: { name: 'X' }, away: { name: 'Y' } };
  const market = { marketName: 'Match Winner', selection: 'home' };
  const groups = tableTennisEvidence(history, event, market, {});
  assert.equal(groups.length, 3);
});
