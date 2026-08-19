import test from 'node:test';
import assert from 'node:assert/strict';
import feedPipeline from '../src/ingestion/feed-pipeline.js';

const { buildBet365DecisivePotentialIndex } = feedPipeline;
const NOW_MS = Date.parse('2026-08-19T18:00:00.000Z');

function completeBook(eventId, bookmaker, quoteTimestamp) {
  return ['home', 'draw', 'away'].map((selection) => ({
    eventId,
    market: 'match_winner',
    family: 'match_winner',
    period: 'full_match',
    line: null,
    selection,
    bookmaker,
    quoteTimestamp,
  }));
}

function eligible(rows, eventId = 'evt-1121') {
  return buildBet365DecisivePotentialIndex(rows, NOW_MS).has(eventId);
}

test('two complete fresh peer bookmakers remain eligible for targeted Bet365 recovery', () => {
  const rows = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:55:00.000Z'),
  ];

  assert.equal(eligible(rows), true);
});

test('one fresh and one stale complete peer bookmaker is not eligible', () => {
  const rows = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:44:59.000Z'),
  ];

  assert.equal(eligible(rows), false);
});

test('two stale complete peer bookmakers are not eligible', () => {
  const rows = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:40:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:30:00.000Z'),
  ];

  assert.equal(eligible(rows), false);
});

test('future-dated or unparseable peer timestamps cannot make recovery eligible', () => {
  const futureRows = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T18:00:01.000Z'),
  ];
  const invalidRows = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', 'not-a-timestamp'),
  ];

  assert.equal(eligible(futureRows), false);
  assert.equal(eligible(invalidRows), false);
});
