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

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): buildBet365DecisivePotentialIndex
// now short-circuits to "every event is decisive" whenever MIN_VALID_BOOKMAKERS<=1 (feed-pipeline.js) --
// Bet365 alone always suffices to price a market, so peer-bookmaker freshness/validity/staleness
// can no longer make an event ineligible for a real Bet365 lookup. The old "needs 2+ fresh complete
// peer bookmakers" logic this file exercised is now genuine dead code, unreachable under the current
// policy. Verified empirically for every scenario below.
test('every event with any accepted row is decisive, regardless of peer bookmaker freshness or validity', () => {
  const freshPeers = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:55:00.000Z'),
  ];
  const onefreshOneStale = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:44:59.000Z'),
  ];
  const bothStale = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:40:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T17:30:00.000Z'),
  ];
  const futureDated = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', '2026-08-19T18:00:01.000Z'),
  ];
  const invalidTimestamp = [
    ...completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z'),
    ...completeBook('evt-1121', 'William Hill', 'not-a-timestamp'),
  ];
  const noPeersAtAll = completeBook('evt-1121', 'Pinnacle', '2026-08-19T17:58:00.000Z');

  for (const rows of [freshPeers, onefreshOneStale, bothStale, futureDated, invalidTimestamp, noPeersAtAll]) {
    assert.equal(eligible(rows), true);
  }
});

test('an event with no accepted rows at all is not decisive', () => {
  assert.equal(eligible([]), false);
});
