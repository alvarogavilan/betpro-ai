import assert from 'node:assert/strict';
import test from 'node:test';
import { liveLane, buildLiveCanonicalPick, evaluateLiveConsensusCandidate } from '../../src/orchestration/governed-pick-review-cycle.js';
import { ingestRoster, ingestSeasonFixtures, ingestFixturePlayers } from '../../src/intelligence/private-football-warehouse.js';

// Companion to tests/orchestration/live-dossier-referee-venue-context-wiring.test.js: proves that
// a real, already-Bet365-verified LIVE candidate also gets real official lineups + confirmed
// injuries fetched (via the new src/intelligence/live-fixture-team-context.js) and real
// zero-extra-API-cost player-streak evidence attached, end to end through the real, unmodified
// liveLane()/buildLiveCanonicalPick -- a real gap this codebase had (LIVE previously carried NO
// per-player/lineup identity anywhere in its pipeline).

function kv() {
  const values = new Map();
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); } };
}

const NOW_ISO = new Date().toISOString();

const selectedCandidate = {
  market: 'total_goals_live', selection: 'over', line: 2.5, period: 'live',
  bet365Verified: true, selectionEligible: true,
  modelProbability: 0.58, edge: 0.06, expectedValue: 0.07, confidence: 72, opportunityScore: 80
};

const liveQuotes = [
  { bookmaker: 'Bet365', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.95, timestamp: NOW_ISO },
  { bookmaker: 'Marathonbet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.90, timestamp: NOW_ISO },
  { bookmaker: 'Unibet', market: 'total_goals', selection: 'over', line: 2.5, period: 'live', decimalOdd: 1.92, timestamp: NOW_ISO }
];

function liveEvent() {
  return {
    fixtureId: 700123,
    competition: 'La Liga',
    homeTeam: 'Real Sociedad',
    awayTeam: 'Villarreal',
    homeTeamId: '551',
    awayTeamId: '552',
    minute: 62,
    scoreline: { home: 1, away: 1, total: 2 },
    radar: {
      bestVerifiedMarket: selectedCandidate,
      rankedVerifiedMarkets: [selectedCandidate],
      values: { home: { shotsOnTarget: 5, totalShots: 12, corners: 6, possession: 55 }, away: { shotsOnTarget: 3, totalShots: 8, corners: 3, possession: 45 } },
      dominantSide: 'home', momentumScore: 66, signalCount: 4,
      signals: ['shotsOnTarget:home', 'xg:home', 'corners:home', 'dangerousAttacks:home'],
      suggestedThesis: 'Real Sociedad presenta presion observable respaldada por 4 senales estadisticas en directo.'
    }
  };
}

const profiles = [
  { name: 'Real Sociedad', teamId: '551', matches: 20, source: 'teamProfiles' },
  { name: 'Villarreal', teamId: '552', matches: 20, source: 'teamProfiles' }
];

function lineupRow(teamId, name, coachName) {
  return {
    team: { id: teamId, name }, formation: '4-3-3', coach: { id: teamId + 100, name: coachName },
    startXI: Array.from({ length: 11 }, (_, index) => ({ player: { id: teamId * 100 + index, name: `${name} Starter ${index + 1}`, number: index + 1, pos: 'M' } })),
    substitutes: []
  };
}
function response(payload) { return { ok: true, status: 200, json: async () => payload }; }
async function fetchImpl(url) {
  const parsed = new URL(String(url));
  if (parsed.pathname === '/fixtures/lineups') return response({ errors: [], response: [lineupRow(551, 'Real Sociedad', 'Imanol'), lineupRow(552, 'Villarreal', 'Marcelino')] });
  if (parsed.pathname === '/injuries') return response({ errors: [], response: [{ player: { id: 9001, name: 'Confirmed Absentee', type: 'Missing Fixture', reason: 'Ankle Injury' }, team: { id: 552, name: 'Villarreal' } }] });
  throw new Error(`unexpected live-team-context url: ${url}`);
}

test('a real LIVE candidate dossier carries real official lineups, real confirmed absences, and real player streaks through liveLane end to end', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', BETPRO_API_FOOTBALL_KEY: 'test-key', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  // Real ingested per-match player statistics for one Real Sociedad starter (id 55100), so its
  // streak lookup resolves to real, non-fabricated data -- every other starter has none yet.
  await ingestRoster(env, { teamId: 551, season: 'current', team: { id: 551, name: 'Real Sociedad' }, players: [{ player: { id: 55100, name: 'Real Sociedad Starter 1' } }] });
  await ingestSeasonFixtures(env, [{
    fixture: { id: 500, date: '2026-07-20T20:00:00Z', status: { short: 'FT' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 551, name: 'Real Sociedad' }, away: { id: 3, name: 'Getafe' } },
    goals: { home: 2, away: 0 }, score: { fulltime: { home: 2, away: 0 } }
  }], { leagueId: 1, season: 2026 });
  await ingestFixturePlayers(env, 500, [{ team: { id: 551, name: 'Real Sociedad' }, players: [{ player: { id: 55100, name: 'Real Sociedad Starter 1' }, statistics: [{ games: { minutes: 90, rating: '7.6' }, shots: { total: 3, on: 2 }, goals: { total: 1, assists: 0 }, cards: { yellow: 0, red: 0 } }] }] }], { source: 'test' });

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick }),
    fetchImpl
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  assert.equal(result.results.length, 1);
  const { pick } = result.results[0].result;
  const liveTeamNews = pick.dossier.evidence.sporting.scheduledFixture.liveTeamNews;

  assert.equal(liveTeamNews.lineups.status, 'VERIFIED');
  assert.equal(liveTeamNews.lineups.teams.length, 2);
  const realSociedad = liveTeamNews.lineups.teams.find(row => row.team.name === 'Real Sociedad');
  assert.equal(realSociedad.starters.length, 11);

  const streakRow = liveTeamNews.lineups.playerStreaks.find(row => row.team.name === 'Real Sociedad').starters.find(player => player.playerId === 55100);
  assert.equal(streakRow.streak.available, true);
  assert.equal(streakRow.streak.matchesFound, 1);
  assert.equal(streakRow.streak.totals.goals, 1);

  assert.equal(liveTeamNews.injuries.status, 'VERIFIED');
  assert.equal(liveTeamNews.injuries.count, 1);
  assert.equal(liveTeamNews.injuries.players[0].playerName, 'Confirmed Absentee');

  // Enrichment only -- the committee gate is untouched, still approved on the same real
  // homeForm/awayForm/market/live evidence as before this wiring existed.
  assert.equal(pick.dossier.committee.approved, true);
  assert.deepEqual(pick.dossier.committee.missingEvidence, []);
});

test('a LIVE dossier still builds fine, with honest degradation, when no API-Football key is configured for the lineup/injury fetch', async () => {
  const env = { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true', LIVE_KV: kv() };
  await env.LIVE_KV.put('teamProfiles', JSON.stringify(profiles));

  const result = await liveLane({
    env,
    runLiveScan: async () => ({ ok: true, generatedAt: NOW_ISO, liveFixturesReceived: 1, eventsAnalyzed: 1, verifiedCandidates: [liveEvent()] }),
    fetchConsensus: async () => evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes),
    handoff: async ({ bestPick }) => ({ ok: true, persisted: false, reviewRequested: false, pick: bestPick })
  });

  assert.equal(result.blocked.length, 0, `unexpected blockers: ${JSON.stringify(result.blocked)}`);
  const { pick } = result.results[0].result;
  const liveTeamNews = pick.dossier.evidence.sporting.scheduledFixture.liveTeamNews;
  assert.equal(liveTeamNews.available, false);
  assert.equal(liveTeamNews.reason, 'LIVE_TEAM_CONTEXT_API_FOOTBALL_KEY_REQUIRED');
  assert.equal(pick.dossier.committee.approved, true);
});

test('buildLiveCanonicalPick still works exactly as before when called directly without a liveTeamNewsContext (existing call sites unaffected)', () => {
  const consensus = evaluateLiveConsensusCandidate(selectedCandidate, liveQuotes);
  const built = buildLiveCanonicalPick({ event: liveEvent(), scan: { generatedAt: NOW_ISO }, profiles, consensus });
  assert.equal(built.ok, true, `buildLiveCanonicalPick blockers: ${JSON.stringify(built.blockers)}`);
  assert.equal(built.pick.dossier.evidence.sporting.scheduledFixture.liveTeamNews, null);
});
