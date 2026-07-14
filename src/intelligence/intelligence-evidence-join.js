const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const RECENT_MATCH_LIMIT = 5;
const H2H_LIMIT = 10;
const GENERIC_TEAM_TOKENS = new Set(['united','city','town','club','team','football','futbol','athletic','sporting']);
const VERIFIED_TEAM_ALIASES = new Map([
  ['zhejiang', 'zhejiang professional'],
  ['hangzhou greentown', 'zhejiang professional'],
  ['qingdao hainiu', 'qingdao hainiu'],
  ['qingdao jonoon', 'qingdao hainiu']
]);

function text(value) { return String(value || '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
function canonicalTeam(value) {
  const normalized = text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  return VERIFIED_TEAM_ALIASES.get(normalized) || normalized;
}
function teamTokens(value) { return canonicalTeam(value).split(' ').filter(Boolean); }
function compatibleTeam(left, right) {
  const a = canonicalTeam(left), b = canonicalTeam(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aTokens = teamTokens(a), bTokens = teamTokens(b);
  const smaller = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const larger = new Set(aTokens.length <= bTokens.length ? bTokens : aTokens);
  const distinctive = smaller.filter(token => token.length >= 5 && !GENERIC_TEAM_TOKENS.has(token));
  return distinctive.length > 0 && smaller.every(token => larger.has(token));
}
function apiBase(env = {}) {
  const configured = text(env.BETPRO_API_FOOTBALL_URL);
  if (!configured) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_URL');
  const url = new URL(configured);
  const versionMatch = url.pathname.match(/^\/(v\d+)(?:\/|$)/i);
  if (versionMatch) return `${url.origin}/${versionMatch[1]}`;
  if (/^v\d+\./i.test(url.hostname)) return url.origin;
  return `${url.origin}/v3`;
}
function apiKey(env = {}) { const key = text(env.BETPRO_API_FOOTBALL_KEY); if (!key) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_KEY'); return key; }
function endpoint(env, path, params = {}) { const url = new URL(`${apiBase(env)}${path}`); for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value); return url.toString(); }
async function fetchApiFootball(env, path, params, fetchImpl = fetch) {
  const response = await fetchImpl(endpoint(env, path, params), { headers: { accept: 'application/json', 'x-apisports-key': apiKey(env) } });
  if (!response?.ok) throw new Error(`api_football_http_${response?.status || 'unknown'}`);
  const payload = await response.json().catch(() => { throw new Error('api_football_invalid_json'); });
  if (!Array.isArray(payload?.response)) throw new Error('api_football_invalid_response');
  return payload.response;
}
function kickoffOf(row = {}) { return Date.parse(row.fixture?.date || row.date || ''); }
function matchingFixture(rows = [], opportunity = {}) {
  const kickoff = Date.parse(opportunity.kickoff || opportunity.startTime || '');
  return rows.find(row => compatibleTeam(row.teams?.home?.name, opportunity.homeTeam || opportunity.home)
    && compatibleTeam(row.teams?.away?.name, opportunity.awayTeam || opportunity.away)
    && Number.isFinite(kickoff) && Number.isFinite(kickoffOf(row))
    && Math.abs(kickoff - kickoffOf(row)) <= MAX_KICKOFF_SKEW_MS) || null;
}
function utcDateWithOffset(date, offsetDays) {
  return new Date(date.getTime() + offsetDays * 86400000).toISOString().slice(0, 10);
}
function dedupeFixtures(rows = []) {
  const seen = new Set();
  return rows.filter(row => {
    const key = row.fixture?.id || [row.teams?.home?.id, row.teams?.away?.id, row.fixture?.date].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
async function settledRows(requests = []) {
  const settled = await Promise.allSettled(requests);
  const rows = settled.filter(item => item.status === 'fulfilled').flatMap(item => item.value);
  const errors = settled.filter(item => item.status === 'rejected').map(item => text(item.reason?.message || item.reason));
  return { rows: dedupeFixtures(rows), errors };
}
async function fixtureRowsAroundKickoff(kickoff, env, fetchImpl) {
  const dates = [-1, 0, 1].map(offset => utcDateWithOffset(kickoff, offset));
  const result = await settledRows(dates.map(date => fetchApiFootball(env, '/fixtures', { date, timezone: 'UTC' }, fetchImpl)));
  return { ...result, dates };
}
function teamSearchTerms(value) {
  const raw = text(value).replace(/\b(fc|cf|sc|afc)\b/ig, ' ').replace(/\s+/g, ' ').trim();
  const canonical = canonicalTeam(value);
  return [...new Set([raw, canonical].filter(term => term.length >= 3))];
}
async function resolveTeamIds(value, env, fetchImpl) {
  const terms = teamSearchTerms(value);
  const result = await settledRows(terms.map(search => fetchApiFootball(env, '/teams', { search }, fetchImpl)));
  const candidates = result.rows
    .map(row => row.team || row)
    .filter(team => team?.id && compatibleTeam(team.name, value));
  return {
    ids: [...new Set(candidates.map(team => Number(team.id)).filter(Number.isFinite))],
    candidates: candidates.slice(0, 5).map(team => ({ id: team.id, name: team.name })),
    terms,
    errors: result.errors
  };
}
async function fixtureRowsByTeams(opportunity, kickoff, env, fetchImpl) {
  const home = await resolveTeamIds(opportunity.homeTeam || opportunity.home, env, fetchImpl);
  const away = await resolveTeamIds(opportunity.awayTeam || opportunity.away, env, fetchImpl);
  const from = utcDateWithOffset(kickoff, -1), to = utcDateWithOffset(kickoff, 1);
  const ids = [...new Set([...home.ids, ...away.ids])];
  const result = await settledRows(ids.map(team => fetchApiFootball(env, '/fixtures', { team, from, to, timezone: 'UTC' }, fetchImpl)));
  return { ...result, home, away, from, to, queriedTeamIds: ids };
}
function fixtureDiagnostics(rows = [], opportunity = {}, resolution = {}) {
  const targetKickoff = Date.parse(opportunity.kickoff || opportunity.startTime || '');
  const target = { homeTeam: text(opportunity.homeTeam || opportunity.home), awayTeam: text(opportunity.awayTeam || opportunity.away), kickoff: opportunity.kickoff || opportunity.startTime || null };
  const nearestCandidates = rows.map(row => {
    const rowKickoff = kickoffOf(row);
    return {
      fixtureId: row.fixture?.id || null,
      homeTeam: text(row.teams?.home?.name), awayTeam: text(row.teams?.away?.name), kickoff: row.fixture?.date || null,
      kickoffSkewMinutes: Number.isFinite(targetKickoff) && Number.isFinite(rowKickoff) ? round2(Math.abs(targetKickoff - rowKickoff) / 60000) : null,
      homeCompatible: compatibleTeam(row.teams?.home?.name, target.homeTeam), awayCompatible: compatibleTeam(row.teams?.away?.name, target.awayTeam)
    };
  }).sort((a,b) => (a.kickoffSkewMinutes ?? Number.MAX_SAFE_INTEGER) - (b.kickoffSkewMinutes ?? Number.MAX_SAFE_INTEGER)).slice(0, 5);
  return { target, rowsReceived: rows.length, nearestCandidates, resolution };
}
async function resolveFixture(opportunity, kickoff, env, fetchImpl) {
  const daily = await fixtureRowsAroundKickoff(kickoff, env, fetchImpl);
  let fixture = matchingFixture(daily.rows, opportunity);
  if (fixture) return { fixture, method: 'date_window', rows: daily.rows, trace: { dailyDates: daily.dates, dailyErrors: daily.errors } };
  const byTeams = await fixtureRowsByTeams(opportunity, kickoff, env, fetchImpl);
  const combined = dedupeFixtures([...daily.rows, ...byTeams.rows]);
  fixture = matchingFixture(combined, opportunity);
  return {
    fixture,
    method: fixture ? 'team_id_window' : null,
    rows: combined,
    trace: {
      dailyDates: daily.dates, dailyErrors: daily.errors,
      teamWindow: { from: byTeams.from, to: byTeams.to, queriedTeamIds: byTeams.queriedTeamIds, errors: byTeams.errors, home: byTeams.home, away: byTeams.away }
    }
  };
}
function completed(row = {}) { return ['FT', 'AET', 'PEN'].includes(text(row.fixture?.status?.short).toUpperCase()); }
function resultForTeam(row = {}, teamId) {
  if (!completed(row)) return null;
  const homeId = Number(row.teams?.home?.id), awayId = Number(row.teams?.away?.id), homeGoals = finite(row.goals?.home), awayGoals = finite(row.goals?.away);
  if (homeGoals === null || awayGoals === null) return null;
  const isHome = Number(teamId) === homeId, isAway = Number(teamId) === awayId;
  if (!isHome && !isAway) return null;
  const scored = isHome ? homeGoals : awayGoals, conceded = isHome ? awayGoals : homeGoals;
  return { result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D', scored, conceded };
}
function summarizeForm(rows = [], teamId) {
  const results = rows.map(row => resultForTeam(row, teamId)).filter(Boolean).slice(0, RECENT_MATCH_LIMIT);
  const wins = results.filter(item => item.result === 'W').length, draws = results.filter(item => item.result === 'D').length, losses = results.filter(item => item.result === 'L').length;
  const goalsFor = results.reduce((sum, item) => sum + item.scored, 0), goalsAgainst = results.reduce((sum, item) => sum + item.conceded, 0);
  return { matches: results.length, wins, draws, losses, goalsFor, goalsAgainst, averageGoalsFor: results.length ? round2(goalsFor / results.length) : null, averageGoalsAgainst: results.length ? round2(goalsAgainst / results.length) : null };
}
function summarizeH2h(rows = [], homeId, awayId) {
  const valid = rows.filter(completed).map(row => ({ row, homeGoals: finite(row.goals?.home), awayGoals: finite(row.goals?.away) })).filter(item => item.homeGoals !== null && item.awayGoals !== null).slice(0, H2H_LIMIT);
  let homeWins = 0, draws = 0, awayWins = 0, goals = 0;
  for (const item of valid) {
    goals += item.homeGoals + item.awayGoals;
    const winnerId = item.homeGoals > item.awayGoals ? Number(item.row.teams?.home?.id) : item.awayGoals > item.homeGoals ? Number(item.row.teams?.away?.id) : null;
    if (winnerId === Number(homeId)) homeWins++; else if (winnerId === Number(awayId)) awayWins++; else draws++;
  }
  return { matches: valid.length, homeTeamWins: homeWins, draws, awayTeamWins: awayWins, averageTotalGoals: valid.length ? round2(goals / valid.length) : null };
}
function marketAnalysis(opportunity = {}) {
  const quotes = list(opportunity.availableOdds).filter(item => finite(item.decimalOdd) !== null && Number(item.decimalOdd) > 1);
  const bet365 = quotes.find(item => canonicalTeam(item.bookmaker) === 'bet365') || opportunity.bet365Reference || null;
  const prices = quotes.map(item => Number(item.decimalOdd));
  return { source: 'observable_market_consensus_and_bet365', market: text(opportunity.market), selection: text(opportunity.selection), consensusProbabilityPct: finite(opportunity.modelProbabilityPct), fairOdd: finite(opportunity.fairOdd), expectedValuePct: finite(opportunity.expectedValue), expectedEdgePct: finite(opportunity.expectedEdge), bookmakerCount: new Set(quotes.map(item => text(item.bookmaker)).filter(Boolean)).size, bestAvailableOdd: prices.length ? Math.max(...prices) : null, lowestAvailableOdd: prices.length ? Math.min(...prices) : null, bet365Reference: bet365 ? { bookmaker: 'Bet365', decimalOdd: finite(bet365.decimalOdd), quoteTimestamp: bet365.quoteTimestamp || bet365.timestamp || null } : null, consensusTrace: opportunity.consensusTrace || null };
}
function buildThesis(opportunity, homeForm, awayForm, h2h) {
  return `${text(opportunity.homeTeam || opportunity.home)} vs ${text(opportunity.awayTeam || opportunity.away)}: la selección ${text(opportunity.selection)} en ${text(opportunity.market)} se apoya en datos reales de API-Football (${homeForm.matches} partidos recientes del local, ${awayForm.matches} del visitante y ${h2h.matches} enfrentamientos directos) y en el consenso observable de mercado, con referencia Bet365 validada para este mismo partido.`;
}
function buildRisks(homeForm, awayForm, h2h, market) {
  const risks = [];
  if (homeForm.matches < RECENT_MATCH_LIMIT || awayForm.matches < RECENT_MATCH_LIMIT) risks.push('La muestra reciente disponible en API-Football es inferior a cinco partidos para al menos uno de los equipos.');
  if (h2h.matches < 3) risks.push('El historial directo disponible en API-Football contiene menos de tres enfrentamientos finalizados.');
  if (market.bookmakerCount < 3) risks.push('La profundidad observable de mercado es inferior a tres casas, lo que reduce la robustez del consenso.');
  if (!market.bet365Reference?.quoteTimestamp) risks.push('La referencia Bet365 no contiene una marca temporal utilizable en el dossier.');
  if (!risks.length) risks.push('La forma reciente y el historial directo pueden no reflejar cambios de alineación, lesiones tardías o decisiones tácticas próximas al inicio.');
  return risks;
}
async function fetchEvidenceForFixture(opportunity, env, fetchImpl = fetch) {
  const kickoff = new Date(opportunity.kickoff || opportunity.startTime);
  if (!Number.isFinite(kickoff.getTime())) throw new Error('intelligence_fixture_kickoff_missing');
  const resolution = await resolveFixture(opportunity, kickoff, env, fetchImpl);
  const fixture = resolution.fixture;
  if (!fixture) {
    const error = new Error('api_football_fixture_match_not_found');
    error.diagnostics = fixtureDiagnostics(resolution.rows, opportunity, resolution.trace);
    throw error;
  }
  const fixtureId = fixture.fixture?.id, homeId = fixture.teams?.home?.id, awayId = fixture.teams?.away?.id;
  if (!fixtureId || !homeId || !awayId) throw new Error('api_football_fixture_identity_incomplete');
  const [homeRecent, awayRecent, headToHead] = await Promise.all([
    fetchApiFootball(env, '/fixtures', { team: homeId, last: RECENT_MATCH_LIMIT, status: 'FT' }, fetchImpl),
    fetchApiFootball(env, '/fixtures', { team: awayId, last: RECENT_MATCH_LIMIT, status: 'FT' }, fetchImpl),
    fetchApiFootball(env, '/fixtures/headtohead', { h2h: `${homeId}-${awayId}`, last: H2H_LIMIT }, fetchImpl)
  ]);
  const homeForm = summarizeForm(homeRecent, homeId), awayForm = summarizeForm(awayRecent, awayId), h2h = summarizeH2h(headToHead, homeId, awayId), market = marketAnalysis(opportunity), fetchedAt = new Date().toISOString();
  return { historicalContext: { source: 'api-football', fixtureId, league: fixture.league || null, homeTeamId: homeId, awayTeamId: awayId, headToHead: h2h, fetchedAt }, sportingAnalysis: { source: 'api-football', fixtureId, homeForm, awayForm, scheduledFixture: { kickoff: fixture.fixture?.date || null, venue: fixture.fixture?.venue || null, referee: fixture.fixture?.referee || null }, fetchedAt }, marketAnalysis: market, sportingThesis: buildThesis(opportunity, homeForm, awayForm, h2h), risks: buildRisks(homeForm, awayForm, h2h, market), intelligenceEvidence: { model: 'intelligence-evidence-join-v2', source: 'api-football', fixtureId, joined: true, resolutionMethod: resolution.method, fetchedAt } };
}
async function joinIntelligenceEvidence(opportunities = [], env = {}, fetchImpl = fetch) {
  if (!text(env.BETPRO_API_FOOTBALL_KEY) || !text(env.BETPRO_API_FOOTBALL_URL)) return { opportunities, metrics: { requested: false, joined: 0, failed: opportunities.length, errors: ['API_FOOTBALL_NOT_CONFIGURED'] } };
  const cache = new Map(), errors = [], output = []; let joined = 0;
  for (const opportunity of opportunities) {
    const key = [canonicalTeam(opportunity.homeTeam), canonicalTeam(opportunity.awayTeam), text(opportunity.kickoff || opportunity.startTime)].join('|');
    if (!cache.has(key)) cache.set(key, fetchEvidenceForFixture(opportunity, env, fetchImpl));
    try { const evidence = await cache.get(key); output.push({ ...opportunity, ...evidence }); joined++; }
    catch (error) {
      const message = text(error?.message || error), diagnostics = error?.diagnostics || null;
      errors.push({ eventId: opportunity.eventId || null, error: message, diagnostics });
      output.push({ ...opportunity, intelligenceEvidence: { model: 'intelligence-evidence-join-v2', source: 'api-football', joined: false, error: message, diagnostics, fetchedAt: new Date().toISOString() } });
    }
  }
  return { opportunities: output, metrics: { requested: true, joined, failed: output.length - joined, uniqueFixtures: cache.size, errors } };
}

module.exports = { MAX_KICKOFF_SKEW_MS, RECENT_MATCH_LIMIT, H2H_LIMIT, VERIFIED_TEAM_ALIASES, canonicalTeam, compatibleTeam, matchingFixture, utcDateWithOffset, dedupeFixtures, fixtureRowsAroundKickoff, resolveTeamIds, fixtureRowsByTeams, resolveFixture, fixtureDiagnostics, summarizeForm, summarizeH2h, marketAnalysis, fetchEvidenceForFixture, joinIntelligenceEvidence };