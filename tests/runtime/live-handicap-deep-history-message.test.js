import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalLines } from '../../src/runtime/live-candidate-private-telegram.js';

test('Asian handicap CEO history exposes win margins, venue context and explicit non-applied calibration warning',()=>{
  const team={matches:10,wins:6,draws:2,losses:2,winByOnePct:20,winByTwoPlusPct:40,lossByOnePct:10,lossByTwoPlusPct:10,goalsForPerMatch:1.8,goalsAgainstPerMatch:0.9,goalDifferencePerMatch:0.9,home:{matches:6,wins:4,draws:1,losses:1,winByOnePct:16.7,winByTwoPlusPct:50,lossByOnePct:16.7,lossByTwoPlusPct:0,goalsForPerMatch:2,goalsAgainstPerMatch:0.8,goalDifferencePerMatch:1.2}};
  const opponent={matches:10,wins:3,draws:2,losses:5,lossByOnePct:20,lossByTwoPlusPct:30};
  const rows=historicalLines({market:'asian_handicap_live',selection:'home',homeTeam:'Home FC',awayTeam:'Away FC',line:-0.5},{analysedHomeFixtures:10,analysedAwayFixtures:10,analysedHeadToHead:0,deep:{home:team,away:opponent,headToHead:{homeTeam:{matches:0}}}});
  const copy=rows.join('\n');
  assert.match(copy,/ganó por 2\+/);
  assert.match(copy,/ganó por 1/);
  assert.match(copy,/GF\/GC/);
  assert.match(copy,/DG\/partido/);
  assert.match(copy,/perdió por 2\+/);
  assert.match(copy,/no se suman al % del hándicap/i);
});
