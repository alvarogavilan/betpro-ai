import assert from 'node:assert/strict';
import test from 'node:test';
import { runFeedPickPipeline } from '../../src/ingestion/feed-pipeline.js';
import { proposalFromCanonicalPick, handoffBestPickToPrivateReview } from '../../src/orchestration/pick-review-handoff.js';

// This test drives one realistic prematch fixture through the entire real, unmodified
// pipeline -- provider fetch, market consensus, intelligence evidence join, committee
// approval, canonical pick construction, and the private-review handoff -- using only
// realistic mock HTTP responses (the exact shapes api-football's /odds, /fixtures and
// /fixtures/headtohead endpoints return). No pipeline module is mocked or bypassed.
//
// P0 2026-09-10 (CTO directive, real Fenerbahce vs AS Roma incident): this fixture's fake
// provider only ever quotes "Match Winner" (see apiFootballOddsResponse() below), so the only
// real candidate the pipeline can build for it is match_winner. That family is now
// ANALYSIS_ONLY-only -- it must never reach PENDING_HUMAN_REVIEW, shadow persistence or
// Telegram. This test now proves the golden path's upstream mechanics (provider fetch, market
// consensus, intelligence evidence join, committee approval, canonical pick construction) are
// still fully intact and unmodified, while confirming proposalFromCanonicalPick correctly
// refuses to deliver the resulting match_winner candidate -- the correct real-world outcome is
// NO PICK, never a fabricated substitute.

const NOW = Date.now();
const KICKOFF = new Date(NOW + 8 * 3600 * 1000).toISOString();
const NOW_ISO = new Date(NOW).toISOString();
const HOME_ID = 501, AWAY_ID = 502, FIXTURE_ID = 999001;

function apiFootballOddsResponse() {
  return {
    get: 'odds', parameters: {}, errors: [], results: 1, paging: { current: 1, total: 1 },
    response: [{
      fixture: { id: FIXTURE_ID, date: KICKOFF },
      league: { name: 'La Liga' },
      teams: { home: { name: 'Real Sociedad' }, away: { name: 'Villarreal' } },
      update: NOW_ISO,
      bookmakers: [
        { name: 'Bet365', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.45' }, { value: 'Draw', odd: '3.30' }, { value: 'Away', odd: '3.20' }] }] },
        { name: 'Marathonbet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.15' }, { value: 'Draw', odd: '3.40' }, { value: 'Away', odd: '3.60' }] }] },
        { name: 'Unibet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.18' }, { value: 'Draw', odd: '3.35' }, { value: 'Away', odd: '3.55' }] }] }
      ]
    }]
  };
}
function matchRow() {
  return { fixture: { id: FIXTURE_ID, date: KICKOFF, venue: { name: 'Reale Arena' }, referee: 'Real Referee', status: { short: 'NS' } }, league: { name: 'La Liga', season: 2026 }, teams: { home: { id: HOME_ID, name: 'Real Sociedad' }, away: { id: AWAY_ID, name: 'Villarreal' } }, goals: { home: null, away: null } };
}
function completedRow(id, homeId, homeName, awayId, awayName, homeGoals, awayGoals, daysAgo) {
  return { fixture: { id, date: new Date(NOW - daysAgo * 86400000).toISOString(), status: { short: 'FT' } }, league: { name: 'La Liga', season: 2026 }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: homeGoals, away: awayGoals } };
}
// 2026-09-03 (issue #837 follow-up): under Bet365-only pricing (feed-pipeline.js
// MIN_VALID_BOOKMAKERS=1), a market's price and its "fair" probability both come from the SAME
// single book (Bet365) -- de-vigging Bet365's own quote and comparing it back against Bet365's
// own price is circular and can never show edge (Real Sociedad and Villarreal previously shared
// identical, perfectly symmetric recent form here, which is exactly the "no real signal" case
// applyIndependentModel is supposed to reject). This fixture now gives Real Sociedad a genuinely
// stronger, but not implausibly dominant, real recent record than Villarreal, so the independent
// sporting-probability model (the real, unmodified model -- never fabricated here) finds a
// conservative edge on "home" that clears its own MIN_INDEPENDENT_EV/EDGE thresholds without
// tripping its SPORTING_MARKET_DISAGREEMENT safety check.
function recentFormRows(teamId, teamName) {
  const opponents = ['Getafe', 'Alaves', 'Osasuna', 'Girona', 'Celta Vigo'];
  const homeGoalsFor = [2, 2, 2, 2, 1], homeGoalsAgainst = [1, 1, 1, 1, 1];
  const awayGoalsFor = [1, 1, 1, 1, 1], awayGoalsAgainst = [1, 1, 1, 2, 2];
  if (teamId === HOME_ID) return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, homeGoalsFor[i], homeGoalsAgainst[i], 7 * (i + 1)));
  return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, awayGoalsFor[i], awayGoalsAgainst[i], 7 * (i + 1)));
}
function h2hRows() {
  return [
    completedRow(600001, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 2, 1, 200),
    completedRow(600002, AWAY_ID, 'Villarreal', HOME_ID, 'Real Sociedad', 1, 1, 400),
    completedRow(600003, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 2, 0, 600)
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
      const teamName = teamId === HOME_ID ? 'Real Sociedad' : teamId === AWAY_ID ? 'Villarreal' : null;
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
  BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway',
  BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED: 'true'
};

test('one realistic 3-bookmaker Bet365-verified prematch fixture builds a fully-governed match_winner candidate end-to-end, but ANALYSIS_ONLY correctly blocks its delivery (NO PICK)', async () => {
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'the-odds-api', allowRemote: true, fetchImpl });
  assert.ok(result.bestPick, 'expected a best pick to be selected from real 3-bookmaker consensus');
  assert.equal(result.bestPick.dossier?.committee?.approved, true);
  assert.deepEqual(result.bestPick.dossier?.committee?.vetoes, []);
  assert.deepEqual(result.bestPick.dossier?.committee?.missingEvidence, []);

  const built = proposalFromCanonicalPick(result.bestPick);
  assert.equal(built.ok, false, `expected the ANALYSIS_ONLY policy to block this match_winner candidate; got blockers: ${JSON.stringify(built.blockers)}`);
  assert.deepEqual(built.blockers, ['MATCH_WINNER_ANALYSIS_ONLY_POLICY']);
  assert.equal(built.proposal, null);

  let persisted = null, telegram = null;
  const dependencies = {
    persistShadowPickRecord: async (_env, { proposal, evidenceHash }) => {
      persisted = { proposal, evidenceHash };
      return { persisted: true, record: { recordId: 'SR-TEST-1', state: 'SHADOW_PENDING_HUMAN_REVIEW', observedAt: proposal.candidate.observedAt, publication: { live: proposal.candidate.live, kickoff: proposal.candidate.kickoff }, telegram: {} }, key: 'shadow:test:1' };
    },
    sendPendingReviewTelegram: async (_env, record, key) => {
      telegram = { record, key };
      return { ok: true, messageId: 424242, chatId: -100999, reviewId: 'rev-1' };
    }
  };
  const handoff = await handoffBestPickToPrivateReview({ env, bestPick: result.bestPick, dependencies });
  assert.equal(handoff.ok, false);
  assert.equal(handoff.stage, 'validation');
  assert.deepEqual(handoff.blockers, ['MATCH_WINNER_ANALYSIS_ONLY_POLICY']);
  assert.equal(persisted, null, 'a match_winner candidate must never reach Shadow Ledger persistence');
  assert.equal(telegram, null, 'a match_winner candidate must never reach Telegram');
});
