import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';
import { proposalFromCanonicalPick, handoffBestPickToPrivateReview } from '../../src/orchestration/pick-review-handoff.js';

// Companion to prematch-golden-path-end-to-end.test.js, for the LIVE lane: drives one
// realistic in-play candidate through the real, unmodified buildLiveCanonicalPick (which
// itself calls the real committee via buildMatchDossier) and the private-review handoff.
// Proves the LIVE governed path -- separately from PREMATCH -- has no demonstrable code
// blocker preventing a real, well-evidenced in-play candidate from reaching
// PENDING_HUMAN_REVIEW when given a genuine Bet365-verified live quote, sufficient
// team-profile history, and live statistical signals.
//
// 2026-09-03 (issue #837, owner-authorized GLOBAL Bet365-only policy): Marathonbet/Unibet in
// `liveQuotes` below are now discarded entirely by evaluateLiveConsensusCandidate -- Bet365 alone
// satisfies the consensus. Kept in the fixture to prove they're genuinely irrelevant (not merely
// unused) rather than rewriting this into a single-quote fixture. Verified empirically.

const NOW_ISO = new Date().toISOString();

const selectedCandidate = {
  market: 'total_goals_live', selection: 'over', line: 2.5, period: 'live',
  bet365Verified: true, selectionEligible: true,
  // edge/expectedValue kept mathematically consistent with modelProbability (0.58) and the real
  // Bet365 quote below (1.95): impliedProbability=1/1.95=0.5128, edge=0.58-0.5128=0.0672,
  // expectedValue=0.58*1.95-1=0.131 -- P0 2026-09-10's supplied-vs-recomputed consistency gate
  // (pick-review-handoff.js) now hard-blocks on genuine mismatches, so this fixture's synthetic
  // numbers must actually agree instead of merely looking plausible.
  modelProbability: 0.58, edge: 0.0672, expectedValue: 0.131, confidence: 72, opportunityScore: 80
};

// evaluateLiveConsensusCandidate/exactLiveQuotes match raw quotes against
// bet365-live-quote-normalizer's candidateMarket() alias table, which maps the radar's
// "total_goals_live" family to the canonical "total_goals" market name real normalized
// provider quotes carry -- using "total_goals_live" here (the radar's own name) would
// silently produce zero matching quotes.
const liveQuotes = [
  { bookmaker: 'Bet365', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.95, timestamp: NOW_ISO },
  { bookmaker: 'Marathonbet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.90, timestamp: NOW_ISO },
  { bookmaker: 'Unibet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.92, timestamp: NOW_ISO }
];

const event = {
  fixtureId: 555001,
  competition: 'La Liga',
  homeTeam: 'Real Sociedad',
  awayTeam: 'Villarreal',
  // 2026-09-02 (commit b4cf778e, "bind warehouse evidence to canonical team IDs"): a governed
  // LIVE pick now requires homeTeamId/awayTeamId that resolve to the exact profile's own
  // canonical team identity.
  homeTeamId: '551',
  awayTeamId: '552',
  minute: 62,
  scoreline: { home: 1, away: 1, total: 2 },
  radar: {
    bestVerifiedMarket: selectedCandidate,
    rankedVerifiedMarkets: [selectedCandidate],
    values: { home: { shotsOnTarget: 5, totalShots: 12, corners: 6, possession: 55 }, away: { shotsOnTarget: 3, totalShots: 8, corners: 3, possession: 45 } },
    dominantSide: 'home',
    momentumScore: 66,
    signalCount: 4,
    signals: ['shotsOnTarget:home', 'xg:home', 'corners:home', 'dangerousAttacks:home'],
    suggestedThesis: 'Real Sociedad presenta presion observable respaldada por 4 senales estadisticas en directo.'
  }
};

const scan = { generatedAt: NOW_ISO };

const profiles = [
  { name: 'Real Sociedad', teamId: '551', matches: 20, source: 'teamProfiles' },
  { name: 'Villarreal', teamId: '552', matches: 20, source: 'teamProfiles' }
];

test('one realistic Bet365-verified live candidate reaches PENDING_HUMAN_REVIEW end-to-end', async () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  assert.equal(consensus.ok, true, `consensus blockers: ${JSON.stringify(consensus.blockers)}`);
  assert.equal(consensus.bookmakerCount, 1, 'Marathonbet/Unibet never survive under Bet365-only');
  assert.ok(consensus.bet365);

  const built = buildLiveCanonicalPick({ event, scan, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.dossier?.committee?.approved, true);
  assert.deepEqual(built.dossier?.committee?.vetoes, []);
  assert.deepEqual(built.dossier?.committee?.missingEvidence, []);

  const proposal = proposalFromCanonicalPick(built.pick);
  assert.equal(proposal.ok, true, `proposal blockers: ${JSON.stringify(proposal.blockers)}`);
  assert.equal(proposal.proposal.status, 'PENDING_HUMAN_REVIEW');

  let persisted = null, telegram = null;
  const dependencies = {
    persistShadowPickRecord: async (_env, { proposal: p, evidenceHash }) => {
      persisted = { proposal: p, evidenceHash };
      return { persisted: true, record: { recordId: 'SR-LIVE-TEST-1', state: 'SHADOW_PENDING_HUMAN_REVIEW', observedAt: p.candidate.observedAt, publication: { live: p.candidate.live, kickoff: p.candidate.kickoff }, telegram: {} }, key: 'shadow:live:test:1' };
    },
    sendPendingReviewTelegram: async (_env, record, key) => {
      telegram = { record, key };
      return { ok: true, messageId: 515151, chatId: -100888, reviewId: 'rev-live-1' };
    }
  };
  const handoff = await handoffBestPickToPrivateReview({ env: { BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED: 'true' }, bestPick: built.pick, dependencies });
  assert.equal(handoff.ok, true);
  assert.equal(handoff.persisted, true);
  assert.equal(handoff.reviewRequested, true);
  assert.ok(persisted, 'shadow ledger persistence must have been invoked with the real proposal');
  assert.equal(persisted.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.ok(telegram, 'private Telegram review request must have been invoked');
});
