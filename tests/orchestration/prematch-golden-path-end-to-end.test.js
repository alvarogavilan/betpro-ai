import assert from 'node:assert/strict';
import test from 'node:test';
import { runFeedPickPipeline } from '../../src/ingestion/feed-pipeline.js';
import { proposalFromCanonicalPick, handoffBestPickToPrivateReview } from '../../src/orchestration/pick-review-handoff.js';

// This test drives one realistic prematch fixture through the entire real, unmodified
// pipeline -- provider fetch, market consensus, intelligence evidence join, committee
// approval, canonical pick construction, and the private-review handoff -- using only
// realistic mock HTTP responses (the exact shapes api-football's /odds, /fixtures and
// /fixtures/headtohead endpoints return). No pipeline module is mocked or bypassed.
// Its purpose is to prove the golden path genuinely reaches PENDING_HUMAN_REVIEW when
// given real 3-bookmaker Bet365-verified, positive-EV data -- something no existing
// isolated unit test exercises together.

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
function recentFormRows(teamId, teamName) {
  const opponents = ['Getafe', 'Alaves', 'Osasuna', 'Girona', 'Celta Vigo'];
  return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, 2, 1, 7 * (i + 1)));
}
function h2hRows() {
  return [
    completedRow(600001, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 1, 1, 200),
    completedRow(600002, AWAY_ID, 'Villarreal', HOME_ID, 'Real Sociedad', 2, 0, 400),
    completedRow(600003, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 3, 1, 600)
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

test('one realistic 3-bookmaker Bet365-verified prematch fixture reaches PENDING_HUMAN_REVIEW end-to-end', async () => {
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'the-odds-api', allowRemote: true, fetchImpl });
  assert.ok(result.bestPick, 'expected a best pick to be selected from real 3-bookmaker consensus');
  assert.equal(result.bestPick.dossier?.committee?.approved, true);
  assert.deepEqual(result.bestPick.dossier?.committee?.vetoes, []);
  assert.deepEqual(result.bestPick.dossier?.committee?.missingEvidence, []);

  const built = proposalFromCanonicalPick(result.bestPick);
  assert.equal(built.ok, true, `proposal blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.proposal.status, 'PENDING_HUMAN_REVIEW');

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
  assert.equal(handoff.ok, true);
  assert.equal(handoff.persisted, true);
  assert.equal(handoff.reviewRequested, true);
  assert.equal(handoff.messageId, 424242);
  assert.ok(persisted, 'shadow ledger persistence must have been invoked with the real proposal');
  assert.equal(persisted.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.ok(telegram, 'private Telegram review request must have been invoked');
});
