const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFeed, eventNotAllowedSample, rejectionReasons } = require('../../src/ingestion/feed-pipeline');

// 2026-08-14 CEO directive: event_not_allowed_or_started became the dominant real PREMATCH
// rejection reason (11004 rejections across 48 real events) after #1049/#1050's sport-budget
// change, with previously only an aggregate count visible. This test locks in that a real
// kickoffDeltaMs and the real event identity survive into a bounded sample, without ever
// freezing or fabricating time -- kickoffDeltaMs is measured against the same nowMs used for
// the actual gate decision.

function feedWith(events) {
  return { source: 'the-odds-api', fetchedAt: new Date().toISOString(), events };
}

test('samples real event_not_allowed_or_started rejections with a real, non-fabricated kickoffDeltaMs', () => {
  const now = Date.now();
  const alreadyStarted = new Date(now - 5 * 60 * 1000).toISOString(); // kicked off 5 min ago
  const futureButNotAllowedStatus = new Date(now + 60 * 60 * 1000).toISOString();
  const events = [
    {
      id: 'evt-started-1', sport: 'football', competition: 'La Liga', homeTeam: 'Real Sociedad', awayTeam: 'Betis',
      startsAt: alreadyStarted, status: 'scheduled',
      odds: [{ market: 'h2h', selection: 'home', decimalOdd: 1.9, bookmaker: 'Bet365', timestamp: new Date().toISOString() }]
    },
    {
      id: 'evt-bad-status-1', sport: 'football', competition: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
      startsAt: futureButNotAllowedStatus, status: 'live',
      odds: [{ market: 'h2h', selection: 'home', decimalOdd: 2.1, bookmaker: 'Bet365', timestamp: new Date().toISOString() }]
    }
  ];
  const { rejected } = normalizeFeed(feedWith(events));
  const reasons = rejectionReasons(rejected);
  assert.equal(reasons.event_not_allowed_or_started, 2);

  const sample = eventNotAllowedSample(rejected);
  assert.equal(sample.length, 2);

  const started = sample.find(item => item.eventId === 'evt-started-1');
  assert.equal(started.status, 'scheduled');
  assert.equal(started.startsAt, alreadyStarted);
  assert.equal(started.homeTeam, 'Real Sociedad');
  assert.equal(started.awayTeam, 'Betis');
  assert.ok(started.kickoffDeltaMs < 0, 'a real past kickoff must show a negative delta, never zero or fabricated');
  assert.ok(started.kickoffDeltaMs <= -4 * 60 * 1000 && started.kickoffDeltaMs >= -6 * 60 * 1000, 'delta must reflect the real ~5 minute gap, not an invented value');

  const badStatus = sample.find(item => item.eventId === 'evt-bad-status-1');
  assert.equal(badStatus.status, 'live');
  assert.ok(badStatus.kickoffDeltaMs > 0, 'a real future kickoff rejected only for its status must show a positive delta');
});

test('eventNotAllowedSample never fabricates entries for other rejection reasons', () => {
  const { rejected } = normalizeFeed(feedWith([
    { id: 'evt-bad-odds', sport: 'football', competition: 'La Liga', homeTeam: 'A', awayTeam: 'B', startsAt: new Date(Date.now() + 3600000).toISOString(), status: 'scheduled', odds: [{ market: 'h2h', selection: 'home', decimalOdd: 0.5, bookmaker: 'Bet365', timestamp: new Date().toISOString() }] }
  ]));
  assert.equal(rejectionReasons(rejected).invalid_decimal_odd, 1);
  assert.equal(eventNotAllowedSample(rejected).length, 0);
});

test('eventNotAllowedSample deduplicates by eventId and respects the bound', () => {
  const now = Date.now();
  const events = Array.from({ length: 12 }, (_, i) => ({
    id: `evt-${i}`, sport: 'football', competition: 'La Liga', homeTeam: `Team ${i}`, awayTeam: `Rival ${i}`,
    startsAt: new Date(now - 60000).toISOString(), status: 'scheduled',
    odds: [
      { market: 'h2h', selection: 'home', decimalOdd: 1.9, bookmaker: 'Bet365', timestamp: new Date().toISOString() },
      { market: 'h2h', selection: 'away', decimalOdd: 2.1, bookmaker: 'Bet365', timestamp: new Date().toISOString() }
    ]
  }));
  const { rejected } = normalizeFeed(feedWith(events));
  assert.equal(rejectionReasons(rejected).event_not_allowed_or_started, 24, 'each of the 12 events has 2 quotes, all rejected');
  const sample = eventNotAllowedSample(rejected);
  assert.equal(sample.length, 8, 'bounded to the default limit');
  assert.equal(new Set(sample.map(item => item.eventId)).size, 8, 'deduplicated by real eventId, never repeats');
});
