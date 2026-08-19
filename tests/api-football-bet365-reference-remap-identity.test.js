const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MAX_KICKOFF_SKEW_MS,
  PICK_RECOVERY_MAX_QUOTE_AGE_MS,
  sameFixture,
  remapToCandidates,
  keepFreshBet365,
} = require('../src/ingestion/api-football-bet365-reference');

const kickoff = '2026-08-20T18:00:00.000Z';
const candidate = {
  id: 'candidate-1',
  homeTeam: 'Abha Club',
  awayTeam: 'Al-Hazem',
  startsAt: kickoff,
  odds: [],
};

function reference(overrides = {}) {
  return {
    id: 'api-football-reference',
    homeTeam: 'Abha',
    awayTeam: 'Al-Hazm',
    startsAt: kickoff,
    odds: [
      {
        bookmaker: 'Bet365',
        market: 'match_winner',
        selection: 'home',
        decimalOdd: 2.1,
        timestamp: '2026-08-20T17:58:00.000Z',
      },
    ],
    ...overrides,
  };
}

test('governed one-edit identity survives Bet365 remap', () => {
  const ref = reference();
  assert.equal(sameFixture(candidate, ref), true);

  const mapped = remapToCandidates([ref], [candidate]);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].apiFootballBet365Reference, true);
  assert.equal(mapped[0].apiFootballReferenceEventId, 'api-football-reference');
  assert.equal(mapped[0].odds.length, 1);
});

test('both team identities must independently satisfy the governed matcher', () => {
  const unrelatedAway = reference({ awayTeam: 'Al-Nassr' });
  assert.equal(sameFixture(candidate, unrelatedAway), false);
  assert.deepEqual(remapToCandidates([unrelatedAway], [candidate]), []);
});

test('existing 10-minute Bet365 remap kickoff window remains strict', () => {
  const outsideWindow = reference({
    startsAt: new Date(Date.parse(kickoff) + MAX_KICKOFF_SKEW_MS + 1).toISOString(),
  });
  assert.equal(sameFixture(candidate, outsideWindow), false);
  assert.deepEqual(remapToCandidates([outsideWindow], [candidate]), []);
});

test('exact names continue to remap', () => {
  const exact = reference({ homeTeam: 'Abha Club', awayTeam: 'Al-Hazem' });
  assert.equal(sameFixture(candidate, exact), true);
  assert.equal(remapToCandidates([exact], [candidate]).length, 1);
});

test('fresh Bet365 requirement is unchanged at <=900 seconds for pick recovery', () => {
  const nowMs = Date.parse('2026-08-20T18:00:00.000Z');
  const fresh = reference({
    odds: [{ bookmaker: 'Bet365', market: 'match_winner', selection: 'home', decimalOdd: 2.1, timestamp: '2026-08-20T17:45:00.000Z' }],
  });
  const stale = reference({
    odds: [{ bookmaker: 'Bet365', market: 'match_winner', selection: 'home', decimalOdd: 2.1, timestamp: '2026-08-20T17:44:59.999Z' }],
  });

  assert.equal(keepFreshBet365([fresh], nowMs, PICK_RECOVERY_MAX_QUOTE_AGE_MS).length, 1);
  assert.equal(keepFreshBet365([stale], nowMs, PICK_RECOVERY_MAX_QUOTE_AGE_MS).length, 0);
});
