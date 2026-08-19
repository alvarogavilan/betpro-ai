const test = require('node:test');
const assert = require('node:assert/strict');

const { enrichWithBet365 } = require('../src/ingestion/feed-pipeline');

function decisiveRows() {
  const kickoff = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const rows = [];
  for (const bookmaker of ['Peer One', 'Peer Two']) {
    for (const [selection, odd] of [['home', 2.2], ['draw', 3.2], ['away', 3.4]]) {
      rows.push({
        opportunityId: `${bookmaker}-${selection}`,
        eventId: 'evt-api-football-recovery',
        homeTeam: 'Alpha FC',
        awayTeam: 'Beta FC',
        kickoff,
        startTime: kickoff,
        market: 'match_winner',
        family: 'match_winner',
        period: 'full_match',
        selection,
        bookmaker,
        provider: bookmaker,
        odd,
        currentOdd: odd,
        entryOdd: odd,
        quoteTimestamp: new Date().toISOString(),
        radarState: 'ANALYZE',
        ruleStatus: 'PASSED'
      });
    }
  }
  return rows;
}

test('API-Football selected PREMATCH enters governed Bet365 recovery for decisive missing-Bet365 consensus', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(result.metrics.joined, 0);
  assert.equal(result.accepted.some(row => row.bet365Reference), false);
  assert.equal(subStages.some(stage => stage.name === 'bet365CandidatesFiltered'), true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
  assert.equal(result.metrics.diagnostics.fallback, 'odds_api_io_not_configured');
});

test('unknown remote provider remains outside Bet365 recovery admission', async () => {
  const subStages = [];
  const rows = decisiveRows();
  const result = await enrichWithBet365({
    accepted: rows,
    env: {},
    source: 'remote',
    selectedProvider: 'unknown-provider',
    fetchImpl: async () => { throw new Error('must not be called'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, false);
  assert.equal(result.accepted, rows);
  assert.deepEqual(subStages, []);
});

test('The Odds API selected PREMATCH retains existing Bet365 recovery admission', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'the-odds-api',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
});
