const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeForm, knockoutStageContext, deriveFirstLegContext, recentRowsForTeam, seasonRowsForTeam, weightedFormProfile, restDaysContext, calendarCongestionContext, marketAnalysis, fetchConfirmedAbsences, fetchStandingsContext, HISTORICAL_DEPTH_LIMIT } = require('../../src/intelligence/intelligence-evidence-join');

const TEAM_ID = 501;
const OPPONENT_ID = 999;

function row({ isHome, scored, conceded, id, leagueId = 39, leagueCountry = 'England', halftime }) {
  return {
    fixture: { id, date: `2026-0${1 + (id % 8)}-01T18:00:00Z`, status: { short: 'FT' } },
    teams: { home: { id: isHome ? TEAM_ID : OPPONENT_ID }, away: { id: isHome ? OPPONENT_ID : TEAM_ID } },
    goals: { home: isHome ? scored : conceded, away: isHome ? conceded : scored },
    ...(halftime ? { score: { halftime: { home: isHome ? halftime.scored : halftime.conceded, away: isHome ? halftime.conceded : halftime.scored } } } : {}),
    league: { id: leagueId, country: leagueCountry }
  };
}

// 15 matches: 10 as home (won all, 2-0), 5 as away (lost all, 0-1) -- real depth beyond the
// old hard 5-match cap, with a genuine home/away split.
const rows = [
  ...Array.from({ length: 10 }, (_, i) => row({ isHome: true, scored: 2, conceded: 0, id: i + 1 })),
  ...Array.from({ length: 5 }, (_, i) => row({ isHome: false, scored: 0, conceded: 1, id: i + 20 }))
];

test('summarizeForm reports real 5/10/20 bands from the same fetched rows, not just the top 5', () => {
  const form = summarizeForm(rows, TEAM_ID);
  assert.equal(form.matches, 5, 'top-level shape stays backward compatible (last-5 based)');
  assert.equal(form.bands.last5.matches, 5);
  assert.equal(form.bands.last10.matches, 10);
  assert.equal(form.bands.last20.matches, 15);
  assert.equal(form.sampleSizeAvailable, 15);
});

test('summarizeForm never pads or estimates a venue split thinner than what was actually played', () => {
  const form = summarizeForm(rows, TEAM_ID);
  assert.equal(form.venueSplit.home.matches, 10);
  assert.equal(form.venueSplit.home.wins, 10);
  assert.equal(form.venueSplit.away.matches, 5);
  assert.equal(form.venueSplit.away.losses, 5);
});

// 2026-09-05 (CTO P0): "Over 0.5 goles 1a parte" -- summarizeForm now also attaches firstHalf
// (team-first-half-goal-form.js, PR #1355) from the same real rows, zero new API calls.
test('summarizeForm attaches real first-half team form from the same fetched rows -- no fabrication when halftime scores are missing', () => {
  const withoutHalftime = summarizeForm(rows, TEAM_ID);
  assert.equal(withoutHalftime.firstHalf.available, false, 'none of these rows carry a real score.halftime -- must fail closed, not fabricate one');

  const withHalftime = [
    ...Array.from({ length: 10 }, (_, i) => row({ isHome: true, scored: 2, conceded: 0, id: i + 1, halftime: { scored: 1, conceded: 0 } })),
    ...Array.from({ length: 5 }, (_, i) => row({ isHome: false, scored: 0, conceded: 1, id: i + 20, halftime: { scored: 0, conceded: 1 } }))
  ];
  const form = summarizeForm(withHalftime, TEAM_ID);
  assert.equal(form.firstHalf.available, true);
  // relevantVenue defaults to 'home' and the 10 real home-venue halftime rows already meet
  // MIN_FIRST_HALF_TEAM_SAMPLE (5), so the venue-specific split is used, not the blended 15.
  assert.equal(form.firstHalf.matches, 10);
  assert.equal(form.firstHalf.sampleSource, 'venue_split');
  assert.ok(Math.abs(form.firstHalf.averageGoalsFor - 1) < 1e-9);
});

test('summarizeForm with a thin real sample reports the true, smaller sampleSizeAvailable rather than fabricating depth', () => {
  const thin = summarizeForm(rows.slice(0, 5), TEAM_ID);
  assert.equal(thin.sampleSizeAvailable, 5);
  assert.equal(thin.bands.last10.matches, 5);
  assert.equal(thin.bands.last20.matches, 5);
});

test('recentRowsForTeam requests HISTORICAL_DEPTH_LIMIT matches in its primary attempt, at the same single-request cost as before', async () => {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(String(url)); return { ok: true, json: async () => ({ response: rows }) }; };
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key' };
  await recentRowsForTeam(TEAM_ID, { fixture: { date: '2026-07-30T00:00:00Z' }, league: { season: 2026 } }, env, fetchImpl);
  assert.equal(calls.length, 1, 'still exactly one API request for the primary attempt');
  assert.match(calls[0], new RegExp(`last=${HISTORICAL_DEPTH_LIMIT}\\b`));
});

test('knockoutStageContext only reports a leg when the provider\'s own round text says so, never inferred', () => {
  assert.deepEqual(knockoutStageContext({ round: 'Copa Sudamericana - Round of 16 - 2nd Leg' }), { round: 'Copa Sudamericana - Round of 16 - 2nd Leg', isFirstLeg: false, isSecondLeg: true, isTwoLeggedTie: true });
  assert.deepEqual(knockoutStageContext({ round: 'Copa Sudamericana - Round of 16 - 1st Leg' }), { round: 'Copa Sudamericana - Round of 16 - 1st Leg', isFirstLeg: true, isSecondLeg: false, isTwoLeggedTie: true });
  const single = knockoutStageContext({ round: 'Regular Season - 12' });
  assert.equal(single.isFirstLeg, false);
  assert.equal(single.isSecondLeg, false);
  assert.equal(single.isTwoLeggedTie, false);
  assert.deepEqual(knockoutStageContext(null), { round: null, isFirstLeg: false, isSecondLeg: false, isTwoLeggedTie: false });
});

// OBJETIVO 3: first-leg/aggregate context must ONLY ever come from a real completed fixture
// already present in the fetched H2H rows -- never inferred or fabricated.
const HOME_ID = 40, AWAY_ID = 41;
function secondLegFixture() {
  return { fixture: { id: 900, date: '2026-08-05T20:00:00Z' }, league: { name: 'Copa Sudamericana', round: 'Round of 16 - 2nd Leg' } };
}
function h2hRow({ id, date, homeId, homeName, awayId, awayName, homeGoals, awayGoals, leagueName = 'Copa Sudamericana' }) {
  return { fixture: { id, date, status: { short: 'FT' } }, league: { name: leagueName }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: homeGoals, away: awayGoals } };
}

test('deriveFirstLegContext finds a real same-competition first leg and reports the actual scoreline, never a fabricated one', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  const h2hRows = [
    h2hRow({ id: 1, date: '2026-07-28T20:00:00Z', homeId: AWAY_ID, homeName: 'Boca Juniors', awayId: HOME_ID, awayName: "O'Higgins", homeGoals: 1, awayGoals: 1 }),
    h2hRow({ id: 2, date: '2024-03-01T20:00:00Z', homeId: HOME_ID, homeName: "O'Higgins", awayId: AWAY_ID, awayName: 'Boca Juniors', homeGoals: 3, awayGoals: 0, leagueName: 'Friendly' })
  ];
  const context = deriveFirstLegContext(h2hRows, secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID);
  assert.equal(context.verified, true);
  assert.equal(context.firstLegScore, '1-1');
  // The first leg was hosted by the CURRENT fixture's away team (Boca) -- so the current
  // home team's (O'Higgins) goals in that leg are the 1 THEY scored away, not the row's
  // "home" column, which belonged to Boca.
  assert.equal(context.currentHomeGoalsInFirstLeg, 1);
  assert.equal(context.currentAwayGoalsInFirstLeg, 1);
  assert.equal(context.aggregateHomeGoals, 1);
  assert.equal(context.aggregateAwayGoals, 1);
  // The 2024 friendly is a different competition and must never be picked as "the" first leg.
  assert.notEqual(context.firstLegDate, '2024-03-01T20:00:00Z');
});

test('deriveFirstLegContext explicitly reports non-verification instead of inventing a first leg', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  assert.deepEqual(deriveFirstLegContext([], secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID), { verified: false, reason: 'FIRST_LEG_NOT_FOUND_IN_AVAILABLE_H2H' });
  // A first-leg fixture itself has no earlier leg to look up.
  const firstLegStage = knockoutStageContext({ name: 'Copa Sudamericana', round: 'Round of 16 - 1st Leg' });
  assert.deepEqual(deriveFirstLegContext([], secondLegFixture(), firstLegStage, HOME_ID, AWAY_ID), { verified: false, reason: 'CURRENT_FIXTURE_IS_FIRST_LEG' });
  // A single-leg competition round never even attempts a first-leg lookup.
  assert.equal(deriveFirstLegContext([], secondLegFixture(), knockoutStageContext({ round: 'Regular Season - 12' }), HOME_ID, AWAY_ID), null);
});

test('deriveFirstLegContext never matches a same-competition meeting outside the plausible tie window', () => {
  const knockoutStage = knockoutStageContext(secondLegFixture().league);
  const tooOld = [h2hRow({ id: 3, date: '2025-01-01T20:00:00Z', homeId: HOME_ID, homeName: "O'Higgins", awayId: AWAY_ID, awayName: 'Boca Juniors', homeGoals: 2, awayGoals: 2 })];
  assert.deepEqual(deriveFirstLegContext(tooOld, secondLegFixture(), knockoutStage, HOME_ID, AWAY_ID), { verified: false, reason: 'FIRST_LEG_NOT_FOUND_IN_AVAILABLE_H2H' });
});

// OBJETIVO 2 (2026-08-03): "cinco partidos recientes no son suficientes si existen más datos
// disponibles" -- a real season-level band, merged from a separately-fetched season row set,
// must surface genuine depth beyond the fixed 20-match window rather than silently capping it.
test('summarizeForm merges a real season band beyond the last-20 window, deduping fixtures already present in both fetches', () => {
  const seasonExtra = Array.from({ length: 8 }, (_, i) => row({ isHome: true, scored: 1, conceded: 1, id: i + 100 }));
  // Overlapping fixture ids (1-5) must be counted once, not twice.
  const overlap = rows.slice(0, 5);
  const form = summarizeForm(rows, TEAM_ID, 'home', { seasonRows: [...overlap, ...seasonExtra] });
  assert.equal(form.bands.season.matches, 15 + 8, 'season band = the 15 already-fetched matches plus the 8 genuinely new ones, overlap deduped');
  assert.equal(form.seasonSampleSizeAvailable, 23);
  // The rolling 5/10/20 bands are untouched by the season merge.
  assert.equal(form.bands.last20.matches, 15);
});

test('summarizeForm never fabricates season depth when no season rows were fetched (e.g. unknown season)', () => {
  const form = summarizeForm(rows, TEAM_ID, 'home', { seasonRows: [] });
  assert.equal(form.bands.season.matches, form.bands.last20.matches);
  assert.equal(form.seasonSampleSizeAvailable, form.sampleSizeAvailable);
});

// Competition relevance: a match in the SAME competition as the evaluated fixture must count
// more toward the weighted average than a same-country-but-different-competition match, which
// in turn must count more than an unrelated foreign competition -- using only the real
// league.id/league.country already present on each fetched row.
test('weightedFormProfile weighs a same-competition match more than a same-country match, and a same-country match more than a foreign one', () => {
  const targetCompetition = { leagueId: 39, leagueCountry: 'England' };
  const sameCompetition = [{ result: 'W', scored: 3, conceded: 0, venue: 'home', leagueId: 39, leagueCountry: 'England' }];
  const sameCountryOnly = [{ result: 'W', scored: 3, conceded: 0, venue: 'home', leagueId: 48, leagueCountry: 'England' }];
  const foreign = [{ result: 'W', scored: 3, conceded: 0, venue: 'home', leagueId: 61, leagueCountry: 'France' }];
  const weak = [{ result: 'L', scored: 0, conceded: 2, venue: 'home', leagueId: 39, leagueCountry: 'England' }];
  const profileFor = matches => weightedFormProfile([...matches, ...weak], 'home', targetCompetition).averageGoalsFor;
  assert.ok(profileFor(sameCompetition) > profileFor(sameCountryOnly), 'a same-competition match must pull the average further than a same-country one');
  assert.ok(profileFor(sameCountryOnly) > profileFor(foreign), 'a same-country match must pull the average further than an unrelated foreign one');
  // Omitting targetCompetition entirely stays neutral (weight 1 for every match), unchanged
  // from the pre-OBJETIVO-2 behavior -- existing callers that don't supply it are unaffected.
  const neutral = weightedFormProfile([...sameCompetition, ...weak], 'home');
  const withNeutralTarget = weightedFormProfile([...sameCompetition, ...weak], 'home', {});
  assert.equal(neutral.averageGoalsFor, withNeutralTarget.averageGoalsFor);
});

test('seasonRowsForTeam fetches the full completed current season in a single real call, and never guesses when the season is unknown', async () => {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(String(url)); return { ok: true, json: async () => ({ response: rows.slice(0, 8) }) }; };
  const env = { BETPRO_API_FOOTBALL_KEY: 'test-key' };
  const withSeason = await seasonRowsForTeam(TEAM_ID, { league: { season: 2026 } }, env, fetchImpl);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /season=2026/);
  assert.match(calls[0], /status=FT/);
  assert.equal(withSeason.rows.length, 8);
  const withoutSeason = await seasonRowsForTeam(TEAM_ID, { league: {} }, env, fetchImpl);
  assert.deepEqual(withoutSeason, { rows: [], attempts: [] });
  assert.equal(calls.length, 1, 'no request at all is made when no real season is known');
});

// OBJETIVO 3 (2026-08-03): rest days since each team's last real completed match, computed
// only from fixture dates already fetched -- never a new lookup, never a fabricated value.
const HOME = 40, AWAY = 41;
function upcomingFixture(kickoff = '2026-08-05T20:00:00Z') { return { fixture: { id: 900, date: kickoff } }; }
function completedFor(teamId, opponentId, daysBeforeKickoffIso, id) { return { fixture: { id, date: daysBeforeKickoffIso, status: { short: 'FT' } }, teams: { home: { id: teamId }, away: { id: opponentId } }, goals: { home: 1, away: 0 } }; }

test('restDaysContext computes real rest days for each team from their own most recent completed match, never guessing', () => {
  const homeRows = [completedFor(HOME, 999, '2026-07-29T20:00:00Z', 1)]; // 7 days before kickoff
  const awayRows = [completedFor(AWAY, 999, '2026-08-02T20:00:00Z', 2)]; // 3 days before kickoff
  const context = restDaysContext(upcomingFixture(), homeRows, awayRows, HOME, AWAY);
  assert.equal(context.homeRestDays, 7);
  assert.equal(context.awayRestDays, 3);
  assert.equal(context.restDaysDeltaAbs, 4);
  assert.equal(context.homeLastMatchDate, '2026-07-29T20:00:00Z');
});

test('restDaysContext never fabricates a value when no prior completed match exists in the fetched window', () => {
  const context = restDaysContext(upcomingFixture(), [], [], HOME, AWAY);
  assert.equal(context.homeRestDays, null);
  assert.equal(context.awayRestDays, null);
  assert.equal(context.restDaysDeltaAbs, null);
});

test('restDaysContext ignores a fetched row that is not actually before the fixture kickoff (e.g. stale/future data)', () => {
  const homeRows = [completedFor(HOME, 999, '2026-08-10T20:00:00Z', 1)]; // AFTER the fixture kickoff -- must not be used
  const context = restDaysContext(upcomingFixture(), homeRows, [], HOME, AWAY);
  assert.equal(context.homeRestDays, null);
});

// OBJETIVO 4 (2026-08-03): marketAnalysis() must pass through discardedMarketConsensus
// (attached upstream in odds-api-io-bet365-adapter.js when a real alternative market also
// reached genuine consensus) as discardedMarkets, so it reaches the human-reviewed dossier.
test('marketAnalysis surfaces real discardedMarketConsensus entries as discardedMarkets, capped at 8, never fabricating one when absent', () => {
  const withAlternative = marketAnalysis({ market: 'match_winner', selection: 'home', discardedMarketConsensus: [{ market: 'double_chance', bookmakerCount: 3, selections: [{ selection: 'home_or_draw', averageOdd: 1.3, impliedProbabilityPct: 40.69 }] }] });
  assert.equal(withAlternative.discardedMarkets.length, 1);
  assert.equal(withAlternative.discardedMarkets[0].market, 'double_chance');
  const withoutAlternative = marketAnalysis({ market: 'match_winner', selection: 'home' });
  assert.deepEqual(withoutAlternative.discardedMarkets, []);
  const capped = marketAnalysis({ market: 'match_winner', selection: 'home', discardedMarketConsensus: Array.from({ length: 12 }, (_, i) => ({ market: `alt_${i}` })) });
  assert.equal(capped.discardedMarkets.length, 8);
});

// "Bajas confirmadas" (2026-08-03): a real call to API-Football's own /injuries?fixture={id}
// endpoint -- the only source of genuinely confirmed absences for this exact match.
test('fetchConfirmedAbsences reports real provider-confirmed absences split by team, never guessing when the call fails', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    assert.match(parsed.pathname, /\/injuries$/);
    assert.equal(parsed.searchParams.get('fixture'), '900');
    return { ok: true, json: async () => ({ response: [
      { player: { name: 'Jugador Local Lesionado', type: 'Missing Fixture', reason: 'Injury' }, team: { id: 40 } },
      { player: { name: 'Jugador Visitante Sancionado', type: 'Missing Fixture', reason: 'Suspended' }, team: { id: 41 } }
    ] }) };
  };
  const result = await fetchConfirmedAbsences(900, 40, 41, { BETPRO_API_FOOTBALL_KEY: 'test' }, fetchImpl);
  assert.equal(result.verified, true);
  assert.equal(result.homeAbsences.length, 1);
  assert.equal(result.homeAbsences[0].name, 'Jugador Local Lesionado');
  assert.equal(result.homeAbsences[0].reason, 'Injury');
  assert.equal(result.awayAbsences.length, 1);
  assert.equal(result.awayAbsences[0].reason, 'Suspended');
});
test('fetchConfirmedAbsences never fabricates a clean bill of health when the real call fails', async () => {
  const result = await fetchConfirmedAbsences(900, 40, 41, { BETPRO_API_FOOTBALL_KEY: 'test' }, async () => ({ ok: false, status: 500, json: async () => ({}) }));
  assert.equal(result.verified, false);
  assert.deepEqual(result.homeAbsences, []);
  assert.deepEqual(result.awayAbsences, []);
});

// "Motivación" (2026-08-03): a real, verifiable proxy from API-Football's own
// /standings?league={id}&season={season} -- current position, points and the provider's own
// zone description -- never a fabricated motivación score.
test('fetchStandingsContext reports each team\'s real league position and points, never inventing one for a competition without a table', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    assert.match(parsed.pathname, /\/standings$/);
    assert.equal(parsed.searchParams.get('league'), '39');
    assert.equal(parsed.searchParams.get('season'), '2026');
    return { ok: true, json: async () => ({ response: [{ league: { standings: [[
      { rank: 2, team: { id: 40 }, points: 60, goalsDiff: 20, group: 'Premier League', description: 'Promotion - Champions League (Group Stage)' },
      { rank: 18, team: { id: 41 }, points: 22, goalsDiff: -18, group: 'Premier League', description: 'Relegation' }
    ]] } }] }) };
  };
  const result = await fetchStandingsContext(39, 2026, 40, 41, { BETPRO_API_FOOTBALL_KEY: 'test' }, fetchImpl);
  assert.equal(result.homeStanding.rank, 2);
  assert.equal(result.homeStanding.points, 60);
  assert.equal(result.homeStanding.description, 'Promotion - Champions League (Group Stage)');
  assert.equal(result.awayStanding.rank, 18);
  assert.equal(result.awayStanding.description, 'Relegation');
});
test('fetchStandingsContext returns null (never a guessed table) when the fixture has no real league/season, e.g. a cup knockout', async () => {
  const result = await fetchStandingsContext(null, null, 40, 41, { BETPRO_API_FOOTBALL_KEY: 'test' }, async () => { throw new Error('should_never_be_called'); });
  assert.equal(result, null);
});
test('fetchStandingsContext returns null when neither team appears in the real standings response, never fabricating a row', async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ response: [{ league: { standings: [[{ rank: 1, team: { id: 999 }, points: 90 }]] } }] }) });
  const result = await fetchStandingsContext(39, 2026, 40, 41, { BETPRO_API_FOOTBALL_KEY: 'test' }, fetchImpl);
  assert.equal(result, null);
});

// "Carga de calendario" (2026-08-03): distinct from rest-days-since-last-match -- counts real
// matches played inside a 14-day window before kickoff, from fixture dates already fetched.
function daysAgoIso(days) { return new Date(Date.parse('2026-08-05T20:00:00Z') - days * 86400000).toISOString(); }
test('calendarCongestionContext counts real matches within the window, never estimating beyond what was actually fetched', () => {
  const homeRows = [1, 4, 8, 20].map((daysAgo, i) => completedFor(HOME, 999, daysAgoIso(daysAgo), i + 500));
  const awayRows = [3].map((daysAgo, i) => completedFor(AWAY, 999, daysAgoIso(daysAgo), i + 600));
  const context = calendarCongestionContext(upcomingFixture(), homeRows, awayRows, HOME, AWAY);
  // 1, 4 and 8 days ago fall inside the 14-day window; 20 days ago does not.
  assert.equal(context.homeMatches, 3);
  assert.equal(context.awayMatches, 1);
  assert.equal(context.windowDays, 14);
});
test('calendarCongestionContext never fabricates a count when no fixture kickoff is known', () => {
  const context = calendarCongestionContext({ fixture: {} }, [completedFor(HOME, 999, daysAgoIso(1), 501)], [], HOME, AWAY);
  assert.equal(context.homeMatches, null);
  assert.equal(context.awayMatches, null);
});
test('buildRisks (via joinIntelligenceEvidence) discloses a real calendar-congestion risk when a team played 3+ real matches in the last 14 days', async () => {
  const { joinIntelligenceEvidence } = require('../../src/intelligence/intelligence-evidence-join');
  const kickoff = '2026-08-05T20:00:00.000Z';
  function row(id, homeId, home, awayId, away, homeGoals, awayGoals, status, date) { return { fixture: { id, date, status: { short: status }, venue: { name: 'Test Ground' }, referee: 'Ref' }, league: { id: 10, name: 'Test League', season: 2026 }, teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } }, goals: { home: homeGoals, away: awayGoals } }; }
  function resp(rows) { return { ok: true, status: 200, json: async () => ({ response: rows }) }; }
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return resp([row(100, 1, 'Congested FC', 2, 'Rival', null, null, 'NS', kickoff)]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '1') return resp([
      row(1, 1, 'Congested FC', 9, 'Opp A', 1, 0, 'FT', daysAgoIso(2)),
      row(2, 9, 'Opp B', 1, 'Congested FC', 1, 1, 'FT', daysAgoIso(6)),
      row(3, 1, 'Congested FC', 9, 'Opp C', 2, 2, 'FT', daysAgoIso(10))
    ]);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.get('team') === '2') return resp([row(4, 2, 'Rival', 9, 'Opp D', 1, 0, 'FT', daysAgoIso(9))]);
    if (parsed.pathname.endsWith('/fixtures/headtohead')) return resp([]);
    if (parsed.pathname.endsWith('/injuries') || parsed.pathname.endsWith('/standings')) return resp([]);
    throw new Error(`unexpected_url_${parsed.pathname}_${parsed.search}`);
  };
  const opportunity = { eventId: 'congestion-event', homeTeam: 'Congested FC', awayTeam: 'Rival', kickoff, market: 'match_winner', selection: 'home', availableOdds: [{ bookmaker: 'Bet365', decimalOdd: 2, quoteTimestamp: kickoff }] };
  const result = await joinIntelligenceEvidence([opportunity], { BETPRO_API_FOOTBALL_KEY: 'secret' }, fetchImpl);
  assert.equal(result.metrics.joined, 1);
  const enriched = result.opportunities[0];
  assert.equal(enriched.historicalContext.congestionContext.homeMatches, 3);
  assert.ok(enriched.risks.some(risk => risk.includes('carga de calendario') && risk.includes('local')));
});
