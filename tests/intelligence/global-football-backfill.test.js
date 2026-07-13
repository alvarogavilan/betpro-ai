import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCompetition,
  buildCompetitionCatalog,
  runCompetitionBackfill,
  getBackfillProgress
} from '../../src/intelligence/global-football-backfill.js';

function kv() {
  const data = new Map();
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    data
  };
}

function leagueRow(overrides = {}) {
  return {
    league: { id: 357, name: 'First Division', type: 'League', logo: 'logo' },
    country: { name: 'Ireland', code: 'IE', flag: 'flag' },
    seasons: [
      { year: 2026, coverage: { fixtures: { events: true, lineups: true, statistics_fixtures: true, statistics_players: true }, players: true, injuries: true, standings: true, predictions: true, odds: true } },
      { year: 2025, coverage: { fixtures: { events: true }, players: true, standings: true, odds: true } },
      { year: 2024, coverage: { fixtures: { events: true }, players: true, standings: true, odds: true } }
    ],
    ...overrides
  };
}

function fixture(id, date, homeId, awayId, referee = 'A. Referee') {
  return {
    fixture: { id, date, timestamp: Date.parse(date) / 1000, timezone: 'UTC', referee, venue: { id: 1, name: 'Ground' }, status: { short: 'FT', elapsed: 90 } },
    league: { id: 357, name: 'First Division', season: 2025, round: 'Regular Season - 1' },
    teams: {
      home: { id: homeId, name: `Team ${homeId}`, logo: 'h', winner: true },
      away: { id: awayId, name: `Team ${awayId}`, logo: 'a', winner: false }
    },
    goals: { home: 2, away: 1 },
    score: { halftime: { home: 1, away: 0 }, fulltime: { home: 2, away: 1 } }
  };
}

test('minor leagues with verified Bet365 evidence receive high priority without major-league bias', () => {
  const entry = normalizeCompetition(leagueRow(), {
    bookmakerEvidence: { 357: [{ bookmaker: 'Bet365' }] },
    majorLeagueIds: [39, 140]
  });
  assert.equal(entry.tier, 'minor');
  assert.equal(entry.bet365.verified, true);
  assert.equal(entry.eligible, true);
  assert.deepEqual(entry.baselineSeasons.slice(0, 2), [2026, 2025]);
  assert.equal(entry.blockers.length, 0);
  assert.ok(entry.priorityScore >= 60);
});

test('Bet365 coverage is never inferred when there is no observed evidence', () => {
  const entry = normalizeCompetition(leagueRow());
  assert.equal(entry.bet365.verified, false);
  assert.ok(entry.blockers.includes('BET365_COVERAGE_UNVERIFIED'));
  assert.equal(entry.eligible, true);
});

test('catalog persists competitions and two-season baseline policy', async () => {
  const LIVE_KV = kv();
  const catalog = await buildCompetitionCatalog({ LIVE_KV }, {
    payload: { response: [leagueRow()] },
    bookmakerEvidence: { 357: ['Bet365'] }
  });
  assert.equal(catalog.metrics.competitions, 1);
  assert.equal(catalog.metrics.bet365Verified, 1);
  assert.equal(catalog.policy.minimumSeasons, 2);
  assert.equal(catalog.policy.prioritizeMinorLeagues, true);
  assert.ok(LIVE_KV.data.has('library:v1:competition-catalog'));
});

test('backfill stores fixtures, teams and referees and resumes by page', async () => {
  const LIVE_KV = kv();
  const rows = [
    fixture(1, '2025-03-01T15:00:00Z', 10, 20),
    fixture(2, '2025-03-08T15:00:00Z', 20, 10),
    fixture(3, '2025-03-15T15:00:00Z', 10, 30)
  ];
  const fetchImpl = async (url) => {
    const season = Number(new URL(url).searchParams.get('season'));
    return { ok: true, async json() { return { response: rows.map(row => ({ ...row, league: { ...row.league, season } })) }; } };
  };
  const env = { LIVE_KV, BETPRO_API_FOOTBALL_KEY: 'test-key' };
  const input = { competitionId: 'api-football:league:357', leagueId: 357, seasons: [2025, 2024], pageSize: 2 };

  const first = await runCompetitionBackfill(env, input, { fetchImpl });
  assert.equal(first.stored, 4);
  assert.equal(first.complete, false);

  const second = await runCompetitionBackfill(env, input, { fetchImpl });
  assert.equal(second.stored, 2);
  assert.equal(second.complete, true);

  const progress = await getBackfillProgress(env, input.competitionId);
  assert.equal(progress.progress.length, 2);
  assert.ok(progress.progress.every(item => item.complete));
  assert.ok([...LIVE_KV.data.keys()].some(key => key.includes('api-football%3Afixture%3A1')));
  assert.ok([...LIVE_KV.data.keys()].some(key => key.includes('api-football%3Ateam%3A10')));
  assert.ok([...LIVE_KV.data.keys()].some(key => key.includes('api-football%3Areferee-name')));
  assert.deepEqual(progress.safety, { telegram: false, x: false, betting: false, payments: false });
});

test('backfill refuses a single-season request', async () => {
  await assert.rejects(
    runCompetitionBackfill({ LIVE_KV: kv() }, { competitionId: 'api-football:league:357', leagueId: 357, seasons: [2025] }),
    /competition_and_two_seasons_required/
  );
});
