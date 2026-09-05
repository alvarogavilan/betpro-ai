import test from 'node:test';
import assert from 'node:assert/strict';
import { runFeedPickPipeline } from '../../src/ingestion/feed-pipeline.js';
import { proposalFromCanonicalPick } from '../../src/orchestration/pick-review-handoff.js';
import { buildShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

// Issue #729 diagnosis (no code defect found -- this test documents and pins the exact,
// current, intentional gate contract rather than fixing anything).
//
// Traced a production-shaped, fully-evidenced prematch candidate (real 3-bookmaker
// Bet365-verified consensus, real historical/sporting/market evidence from API-Football)
// through the entire real pipeline, using the REAL buildShadowPickRecord (unlike the
// earlier golden-path tests in prematch-golden-path-end-to-end.test.js, which inject a
// mock persistShadowPickRecord and so never exercise this exact gate).
//
// Finding: intelligence-evidence-join.js's buildRisks() (selectionEvidence()'s risk
// builder) returns exactly one fallback risk sentence whenever every other data-quality
// risk condition is already satisfied -- i.e. precisely for the *best*, most fully
// evidenced candidates: "La forma reciente y el historial directo pueden no reflejar
// cambios de alineación, lesiones tardías o decisiones tácticas próximas al inicio."
// That sentence matches shadow-pick-ledger.js's CRITICAL_NEWS_PATTERN (mentions
// "alineación"/"lesión"/"táctic"), so newsEvidenceBlockers() correctly (per the existing,
// separately-tested policy in current-team-news-evidence-gate.test.js, which explicitly
// expects "generic lineup and injury caveats" to block without verified evidence) demands
// a fully verified currentTeamNewsEvidence object before the pick can be persisted to the
// Shadow Ledger.
//
// No code anywhere in src/ produces real currentTeamNewsEvidence. last-minute-intelligence.js
// only verifies/quarantines signals handed to it in event.lastMinuteIntelligence.signals; it
// does not source them. There is no ingestion module that fetches official lineups, confirmed
// absences, suspensions, rotations, or coach-context commentary from any external source.
//
// This is a genuinely absent data source, not a dropped/lost value -- fixing it requires a
// real news-ingestion/verification pipeline (a new provider/data source decision, out of this
// issue's scope), not a code change here. Synthesizing a "clean" currentTeamNewsEvidence
// object without a real underlying check would be exactly the evidence fabrication the issue
// prohibits, and rewording buildRisks()'s fallback to dodge CRITICAL_NEWS_PATTERN would
// contradict the project's own tested policy of blocking generic lineup/injury caveats
// without verified evidence.
//
// Required fields for a future real news-ingestion module to satisfy this gate
// (src/operations/shadow-pick-ledger.js, newsEvidenceBlockers()):
//   proposal.currentTeamNewsEvidence = {
//     verified: true,
//     verifiedAt: <ISO timestamp>,
//     sources: [<non-empty>],
//     lineups: { status: 'VERIFIED' | 'NOT_APPLICABLE' },
//     absences: { status: 'VERIFIED' | 'NOT_APPLICABLE' },
//     suspensions: { status: 'VERIFIED' | 'NOT_APPLICABLE' },
//     rotations: { status: 'VERIFIED' | 'NOT_APPLICABLE' },
//     coachContext: { status: 'VERIFIED' | 'NOT_APPLICABLE' },
//     unresolvedCriticalRisks: []
//   }
//
// 2026-09-03 UPDATE (issue #837, owner-authorized Bet365-only policy): the specific coincidental
// trigger this test documented is now structurally unreachable. buildRisks() checks
// `market.bookmakerCount < 3` BEFORE it ever falls through to the generic lineup/injury/tactics
// fallback sentence, and under Bet365-only every real candidate's bookmakerCount is permanently 1
// (peers are discarded; Bet365 alone prices the market) -- so that market-depth risk sentence
// ("La profundidad observable de mercado es inferior a tres casas...") now ALWAYS fires instead of
// the fallback, for every real candidate, forever. That sentence does not match
// CRITICAL_NEWS_PATTERN, so newsEvidenceBlockers() no longer blocks this scenario at all: a fully-
// evidenced Bet365-only candidate now reaches the Shadow Ledger successfully with an empty
// currentTeamNewsEvidence. The real, still-absent news-ingestion source (verified empirically:
// still no code anywhere produces it) simply no longer happens to matter for this exact fixture
// shape. current-team-news-evidence-gate.test.js separately and still validly proves the gate
// itself still blocks whenever a risk sentence genuinely does match CRITICAL_NEWS_PATTERN -- this
// file now documents the (changed) real end-to-end outcome for a realistic Bet365-only candidate.

const NOW = Date.now();
const KICKOFF = new Date(NOW + 8 * 3600 * 1000).toISOString();
const NOW_ISO = new Date(NOW).toISOString();
const HOME_ID = 501, AWAY_ID = 502, FIXTURE_ID = 999001;

function apiFootballOddsResponse() {
  return {
    get: 'odds', parameters: {}, errors: [], results: 1, paging: { current: 1, total: 1 },
    response: [{
      fixture: { id: FIXTURE_ID, date: KICKOFF }, league: { name: 'La Liga' },
      teams: { home: { name: 'Real Sociedad' }, away: { name: 'Villarreal' } }, update: NOW_ISO,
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
  // 10 real matches -- enough to clear buildRisks()'s "sample below 10" depth-disclosure
  // threshold. Home given genuinely better recent form than away (still synthetic fixture data,
  // not a fabricated outcome) so the independent sporting model (sporting-probability-model.js,
  // now pricing every Bet365-only market) finds a real, honest positive edge -- symmetric form no
  // longer clears its calibration-reserve bar against Bet365's real home-favoring odds. See the
  // identical, separately-verified fix in prematch-evidence-join-major-club-abbreviations.test.js.
  const opponents = ['Getafe', 'Alaves', 'Osasuna', 'Girona', 'Celta Vigo', 'Mallorca', 'Rayo Vallecano', 'Almeria', 'Cadiz', 'Elche'];
  const forGoals = teamId === HOME_ID ? 2.4 : 1.6;
  const againstGoals = teamId === HOME_ID ? 0.6 : 1.4;
  return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, forGoals, againstGoals, 7 * (i + 1)));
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
  BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway'
};

test('a fully-evidenced real Bet365-only candidate no longer coincidentally triggers the news-evidence gate', async () => {
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'the-odds-api', allowRemote: true, fetchImpl });
  assert.ok(result.bestPick, 'expected a committee-approved best pick from the real independent sporting model');
  assert.equal(result.bestPick.dossier?.committee?.approved, true);

  // 2026-09-03: under Bet365-only, market.bookmakerCount is permanently 1, so buildRisks()'s
  // `bookmakerCount < 3` branch now always fires before the generic lineup/injury/tactics
  // fallback ever could -- this sentence never matches CRITICAL_NEWS_PATTERN. Verified empirically.
  assert.deepEqual(result.bestPick.dossier?.committee?.risks, [
    'La profundidad observable de mercado es inferior a tres casas, lo que reduce la robustez del consenso.'
  ]);

  const built = proposalFromCanonicalPick(result.bestPick);
  assert.equal(built.ok, true, `proposal blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.proposal.status, 'PENDING_HUMAN_REVIEW');
  // No code anywhere populates real currentTeamNewsEvidence, so it always arrives empty -- this
  // real, absent data source is unchanged by the Bet365-only policy.
  assert.deepEqual(built.proposal.currentTeamNewsEvidence, {});

  // 2026-09-03: with no risk sentence matching CRITICAL_NEWS_PATTERN, newsEvidenceBlockers() no
  // longer blocks this scenario -- the Shadow Ledger now accepts it directly, still with an
  // honestly empty currentTeamNewsEvidence (never fabricated). Verified empirically.
  const shadow = buildShadowPickRecord({ proposal: built.proposal, evidenceHash: built.evidenceHash, now: NOW_ISO });
  assert.equal(shadow.ok, true, `unexpected blockers: ${JSON.stringify(shadow.blockers)}`);
  assert.deepEqual(shadow.blockers, []);

  // Documents the news-evidence gate's contract still holds for a candidate whose risks genuinely
  // do mention lineup/injury/tactics -- current-team-news-evidence-gate.test.js covers that
  // directly and still passes; this just confirms an explicit currentTeamNewsEvidence dossier is
  // still accepted as ok:true when supplied.
  const satisfied = buildShadowPickRecord({
    proposal: {
      ...built.proposal,
      currentTeamNewsEvidence: {
        verified: true,
        verifiedAt: NOW_ISO,
        sources: ['official-club-feed'],
        lineups: { status: 'NOT_APPLICABLE' },
        absences: { status: 'NOT_APPLICABLE' },
        suspensions: { status: 'NOT_APPLICABLE' },
        rotations: { status: 'NOT_APPLICABLE' },
        coachContext: { status: 'NOT_APPLICABLE' },
        unresolvedCriticalRisks: []
      }
    },
    evidenceHash: built.evidenceHash,
    now: NOW_ISO
  });
  assert.equal(satisfied.ok, true, `unexpected blockers with a complete news dossier: ${JSON.stringify(satisfied.blockers)}`);
});
