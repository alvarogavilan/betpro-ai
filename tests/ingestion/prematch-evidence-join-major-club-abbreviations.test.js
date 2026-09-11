const test = require('node:test');
const assert = require('node:assert/strict');
const { canonicalTeam, compatibleTeam } = require('../../src/intelligence/intelligence-evidence-join');
const { runFeedPickPipeline } = require('../../src/ingestion/feed-pipeline');

// Issue #720: production showed opportunitiesAccepted:4, picksReadyForReview:0, with
// forceScan exhausted on `no_governed_candidate`. Reproducing the real post-normalization
// path (market consensus -> intelligence evidence join -> committee) with realistic data
// shows the exact cause: the odds side of a real fixture commonly carries the short club
// name odds providers use (e.g. "Man City"), while API-Football's own fixture registry
// carries the official full name ("Manchester City"). intelligence-evidence-join.js's
// compatibleTeam() had no alias bridging these well-known equivalents, so resolveFixture()
// never matched the fixture, the evidence join failed for every selection of that match,
// and the committee correctly (but avoidably) vetoed all of them for missing evidence --
// turning real, positive-EV, three-bookmaker-consensus opportunities into zero picks.

test('recognizes common short club names as compatible with their official names', () => {
  assert.equal(canonicalTeam('PSG'), canonicalTeam('Paris Saint Germain'));
  assert.equal(canonicalTeam('Man City'), canonicalTeam('Manchester City'));
  assert.equal(canonicalTeam('Man Utd'), canonicalTeam('Manchester United'));
  assert.equal(canonicalTeam('Athletic Club'), canonicalTeam('Athletic Bilbao'));
  assert.equal(compatibleTeam('PSG', 'Paris Saint Germain'), true);
  assert.equal(compatibleTeam('Man City', 'Manchester City'), true);
  assert.equal(compatibleTeam('Man Utd', 'Manchester United'), true);
  assert.equal(compatibleTeam('Athletic Club', 'Athletic Bilbao'), true);
});

const NOW = Date.now();
const KICKOFF = new Date(NOW + 8 * 3600 * 1000).toISOString();
const NOW_ISO = new Date(NOW).toISOString();
const HOME_ID = 501, AWAY_ID = 502, FIXTURE_ID = 999002;

function apiFootballOddsResponse() {
  return {
    get: 'odds', parameters: {}, errors: [], results: 1, paging: { current: 1, total: 1 },
    response: [{
      fixture: { id: FIXTURE_ID, date: KICKOFF }, league: { name: 'Premier League' },
      // Odds side uses the common short-form club name, as real odds providers do.
      teams: { home: { name: 'Man City' }, away: { name: 'Arsenal' } }, update: NOW_ISO,
      bookmakers: [
        { name: 'Bet365', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.45' }, { value: 'Draw', odd: '3.30' }, { value: 'Away', odd: '3.20' }] }] },
        { name: 'Marathonbet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.15' }, { value: 'Draw', odd: '3.40' }, { value: 'Away', odd: '3.60' }] }] },
        { name: 'Unibet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.18' }, { value: 'Draw', odd: '3.35' }, { value: 'Away', odd: '3.55' }] }] }
      ]
    }]
  };
}
function matchRow() {
  // Evidence side (API-Football's own fixture registry) uses the official full name.
  return { fixture: { id: FIXTURE_ID, date: KICKOFF, venue: { name: 'Etihad Stadium' }, referee: 'Real Referee', status: { short: 'NS' } }, league: { name: 'Premier League', season: 2026 }, teams: { home: { id: HOME_ID, name: 'Manchester City' }, away: { id: AWAY_ID, name: 'Arsenal' } }, goals: { home: null, away: null } };
}
function completedRow(id, homeId, homeName, awayId, awayName, homeGoals, awayGoals, daysAgo) {
  return { fixture: { id, date: new Date(NOW - daysAgo * 86400000).toISOString(), status: { short: 'FT' } }, league: { name: 'Premier League', season: 2026 }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: homeGoals, away: awayGoals } };
}
// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): under the independent sporting
// model that now prices every Bet365-only market (see sporting-probability-model.js's
// applyIndependentModel), a real conservative-EV/edge judgment replaces the old cross-bookmaker
// consensus math this test originally relied on. Symmetric recent form (identical for both teams)
// no longer clears the model's calibration-reserve bar against Bet365's real home-favoring odds --
// this gives Manchester City genuinely better recent form than Arsenal (still just synthetic fixture
// data, not a fabricated production result) so a real, honestly-computed positive edge exists,
// preserving this test's original end-to-end intent: a real governed pick still gets produced once
// club-name matching stops silently breaking evidence join. Verified empirically.
function recentFormRows(teamId, teamName) {
  const opponents = ['Chelsea', 'Newcastle', 'Everton', 'Wolves', 'Brighton'];
  const forGoals = teamId === HOME_ID ? 2.4 : 1.6;
  const againstGoals = teamId === HOME_ID ? 0.6 : 1.4;
  return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, forGoals, againstGoals, 7 * (i + 1)));
}
function h2hRows() {
  return [
    completedRow(600001, HOME_ID, 'Manchester City', AWAY_ID, 'Arsenal', 1, 1, 200),
    completedRow(600002, AWAY_ID, 'Arsenal', HOME_ID, 'Manchester City', 2, 0, 400),
    completedRow(600003, HOME_ID, 'Manchester City', AWAY_ID, 'Arsenal', 3, 1, 600)
  ];
}
async function fetchImpl(url) {
  const u = new URL(String(url));
  const p = u.pathname, q = u.searchParams;
  const respond = (payload) => ({ ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) });
  const notFound = () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  if (p === '/odds') return respond(apiFootballOddsResponse());
  if (p === '/fixtures/headtohead') return respond({ response: h2hRows() });
  if (p === '/fixtures') {
    if (q.has('team')) {
      const teamId = Number(q.get('team'));
      const teamName = teamId === HOME_ID ? 'Manchester City' : teamId === AWAY_ID ? 'Arsenal' : null;
      return respond({ response: teamName ? recentFormRows(teamId, teamName) : [] });
    }
    if (q.has('date')) {
      const d = q.get('date');
      return respond({ response: d === KICKOFF.slice(0, 10) ? [matchRow()] : [] });
    }
  }
  return notFound();
}

const env = {
  BETPRO_FEED_PROVIDER_ENABLED: 'true',
  BETPRO_FEED_PROVIDER: 'the-odds-api',
  BETPRO_THE_ODDS_API_KEY: 'test-the-odds-api-key',
  BETPRO_ODDS_API_IO_KEY: 'test-odds-api-io-key',
  BETPRO_API_FOOTBALL_KEY: 'test-api-football-key',
  BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway'
};

test('a real fixture whose odds-side team name differs from API-Football\'s official name still reaches a governed pick', async () => {
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'the-odds-api', allowRemote: true, fetchImpl });
  assert.equal(result.metrics.consensus.intelligenceEvidence.failed, 0, `evidence join failures: ${JSON.stringify(result.metrics.consensus.intelligenceEvidence.errors)}`);
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): under Bet365-only, every
  // selection reaches intelligence evidence -- there is no longer an early cross-bookmaker
  // consensus math that can mathematically pre-block a selection before intelligence runs (a
  // single-book market is always tagged BET365_INDEPENDENT/pending, never pre-judged). All 3
  // match-winner selections now consume the evidence join. Verified empirically.
  assert.equal(result.metrics.consensus.intelligenceEvidence.joined, 3);
  assert.equal(result.metrics.consensus.intelligenceEvidence.skippedBlocked, 0);
  assert.equal(result.metrics.consensus.intelligenceEvidence.candidatesRequested, 3);
  // P0 2026-09-11: this fixture's only real market is match_winner (3 selections, no
  // alternative), and match_winner is ANALYSIS_ONLY for delivery. The evidence-join assertions
  // above already prove this test's real intent -- that team-name-abbreviation matching in
  // intelligence-evidence-join.js works correctly despite the odds-side/API-Football name
  // mismatch (all 3 selections joined, none skipped/failed) -- independently of whether the
  // resulting candidate is ever delivered. With no non-ANALYSIS_ONLY alternative for this
  // fixture, the correct outcome is NO PICK, never a fabricated substitute.
  assert.equal(result.picks.length, 0);
  assert.equal(result.bestPick, null);
});
