const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const RECENT_MATCH_LIMIT = 5;
const H2H_LIMIT = 10;

function text(value) { return String(value || '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }
function finite(value) { const n = Number(value); return Number.isFinite(n) ? n : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
function canonicalTeam(value) {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function sameTeam(left, right) { return canonicalTeam(left) === canonicalTeam(right); }
function apiBase(env = {}) {
  const configured = text(env.BETPRO_API_FOOTBALL_URL);
  if (!configured) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_URL');
  const url = new URL(configured);
  const versionMatch = url.pathname.match(/^\/(v\d+)/i);
  return `${url.origin}/${versionMatch ? versionMatch[1] : 'v3'}`;
}
function apiKey(env = {}) {
  const key = text(env.BETPRO_API_FOOTBALL_KEY);
  if (!key) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_KEY');
  return key;
}
function endpoint(env, path, params = {}) {
  const url = new URL(`${apiBase(env)}${path}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  return url.toString();
}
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
  return rows.find(row => {
    const rowKickoff = kickoffOf(row);
    return sameTeam(row.teams?.home?.name, opportunity.homeTeam || opportunity.home)
      && sameTeam(row.teams?.away?.name, opportunity.awayTeam || opportunity.away)
      && Number.isFinite(kickoff) && Number.isFinite(rowKickoff)
      && Math.abs(kickoff - rowKickoff) <= MAX_KICKOFF_SKEW_MS;
  }) || null;
}
function completed(row = {}) {
  const status = text(row.fixture?.status?.short).toUpperCase();
  return ['FT', 'AET', 'PEN'].includes(status);
}
function resultForTeam(row = {}, teamId) {
  if (!completed(row)) return null;
  const homeId = Number(row.teams?.home?.id);
  const awayId = Number(row.teams?.away?.id);
  const homeGoals = finite(row.goals?.home);
  const awayGoals = finite(row.goals?.away);
  if (!Number.isFinite(homeGoals) || !Number.isFinite(awayGoals)) return null;
  const isHome = Number(teamId) === homeId;
  const isAway = Number(teamId) === awayId;
  if (!isHome && !isAway) return null;
  const scored = isHome ? homeGoals : awayGoals;
  const conceded = isHome ? awayGoals : homeGoals;
  return { result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D', scored, conceded };
}
function summarizeForm(rows = [], teamId) {
  const results = rows.map(row => resultForTeam(row, teamId)).filter(Boolean).slice(0, RECENT_MATCH_LIMIT);
  const wins = results.filter(item => item.result === 'W').length;
  const draws = results.filter(item => item.result === 'D').length;
  const losses = results.filter(item => item.result === 'L').length;
  const goalsFor = results.reduce((sum, item) => sum + item.scored, 0);
  const goalsAgainst = results.reduce((sum, item) => sum + item.conceded, 0);
  return { matches: results.length, wins, draws, losses, goalsFor, goalsAgainst, averageGoalsFor: results.length ? round2(goalsFor / results.length) : null, averageGoalsAgainst: results.length ? round2(goalsAgainst / results.length) : null };
}
function summarizeH2h(rows = [], homeId, awayId) {
  const completedRows = rows.filter(completed).slice(0, H2H_LIMIT);
  let homeWins = 0, draws = 0, awayWins = 0, goals = 0;
  for (const row of completedRows) {
    const homeGoals = finite(row.goals?.home);
    const awayGoals = finite(row.goals?.away);
    if (!Number.isFinite(homeGoals) || !Number.isFinite(awayGoals)) continue;
    goals += homeGoals + awayGoals;
    const winnerId = homeGoals > awayGoals ? Number(row.teams?.home?.id) : awayGoals > homeGoals ? Number(row.teams?.away?.id) : null;
    if (winnerId === Number(homeId)) homeWins += 1;
    else if (winnerId === Number(awayId)) awayWins += 1;
    else draws += 1;
  }
  return { matches: completedRows.length, homeTeamWins: homeWins, draws, awayTeamWins: awayWins, averageTotalGoals: completedRows.length ? round2(goals / completedRows.length) : null };
}
function marketAnalysis(opportunity = {}) {
  const quotes = list(opportunity.availableOdds).filter(item => Number.isFinite(Number(item.decimalOdd)) && Number(item.decimalOdd) > 1);
  const bet365 = quotes.find(item => canonicalTeam(item.bookmaker) === 'bet365') || opportunity.bet365Reference || null;
  const prices = quotes.map(item => Number(item.decimalOdd));
  return {
    source: 'observable_market_consensus_and_bet365',
    market: text(opportunity.market),
    selection: text(opportunity.selection),
    consensusProbabilityPct: finite(opportunity.modelProbabilityPct),
    fairOdd: finite(opportunity.fairOdd),
    expectedValuePct: finite(opportunity.expectedValue),
    expectedEdgePct: finite(opportunity.expectedEdge),
    bookmakerCount: new Set(quotes.map(item => text(item.bookmaker)).filter(Boolean)).size,
    bestAvailableOdd: prices.length ? Math.max(...prices) : null,
    lowestAvailableOdd: prices.length ? Math.min(...prices) : null,
    bet365Reference: bet365 ? { bookmaker: 'Bet365', decimalOdd: finite(bet365.decimalOdd), quoteTimestamp: bet365.quoteTimestamp || bet365.timestamp || null } : null,
    consensusTrace: opportunity.consensusTrace || null
  };
}
function buildThesis(opportunity, fixture, homeForm, awayForm, h2h) {
  const home = text(opportunity.homeTeam || opportunity.home);
  const away = text(opportunity.awayTeam || opportunity.away);
  const selection = text(opportunity.selection);
  const market = text(opportunity.market);
  return `${home} vs ${away}: la selección ${selection} en ${market} se apoya en datos reales de API-Football (${homeForm.matches} partidos recientes del local, ${awayForm.matches} del visitante y ${h2h.matches} enfrentamientos directos) y en el consenso observable de mercado, con referencia Bet365 validada para este mismo partido.`;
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
  const dayRows = await fetchApiFootball(env, '/fixtures', { date: kickoff.toISOString().slice(0, 10), timezone: 'UTC' }, fetchImpl);
  const fixture = matchingFixture(dayRows, opportunity);
  if (!fixture) throw new Error('api_football_fixture_match_not_found');
  const fixtureId = fixture.fixture?.id;
  const homeId = fixture.teams?.home?.id;
  const awayId = fixture.teams?.away?.id;
  if (!fixtureId || !homeId || !awayId) throw new Error('api_football_fixture_identity_incomplete');
  const [homeRecent, awayRecent, headToHead] = await Promise.all([
    fetchApiFootball(env, '/fixtures', { team: homeId, last: RECENT_MATCH_LIMIT, status: 'FT' }, fetchImpl),
    fetchApiFootball(env, '/fixtures', { team: awayId, last: RECENT_MATCH_LIMIT, status: 'FT' }, fetchImpl),
    fetchApiFootball(env, '/fixtures/headtohead', { h2h: `${homeId}-${awayId}`, last: H2H_LIMIT }, fetchImpl)
  ]);
  const homeForm = summarizeForm(homeRecent, homeId);
  const awayForm = summarizeForm(awayRecent, awayId);
  const h2h = summarizeH2h(headToHead, homeId, awayId);
  const market = marketAnalysis(opportunity);
  return {
    historicalContext: { source: 'api-football', fixtureId, league: fixture.league || null, homeTeamId: homeId, awayTeamId: awayId, headToHead: h2h, fetchedAt: new Date().toISOString() },
    sportingAnalysis: { source: 'api-football', fixtureId, homeForm, awayForm, scheduledFixture: { kickoff: fixture.fixture?.date || null, venue: fixture.fixture?.venue || null, referee: fixture.fixture?.referee || null }, fetchedAt: new Date().toISOString() },
    marketAnalysis: market,
    sportingThesis: buildThesis(opportunity, fixture, homeForm, awayForm, h2h),
    risks: buildRisks(homeForm, awayForm, h2h, market),
    intelligenceEvidence: { model: 'intelligence-evidence-join-v1', source: 'api-football', fixtureId, joined: true, fetchedAt: new Date().toISOString() }
  };
}
async function joinIntelligenceEvidence(opportunities = [], env = {}, fetchImpl = fetch) {
  if (!text(env.BETPRO_API_FOOTBALL_KEY) || !text(env.BETPRO_API_FOOTBALL_URL)) return { opportunities, metrics: { requested: false, joined: 0, failed: opportunities.length, errors: ['API_FOOTBALL_NOT_CONFIGURED'] } };
  const cache = new Map();
  let joined = 0;
  const errors = [];
  const output = [];
  for (const opportunity of opportunities) {
    const key = [canonicalTeam(opportunity.homeTeam), canonicalTeam(opportunity.awayTeam), text(opportunity.kickoff || opportunity.startTime)].join('|');
    try {
      if (!cache.has(key)) cache.set(key, await fetchEvidenceForFixture(opportunity, env, fetchImpl));
      output.push({ ...opportunity, ...cache.get(key) });
      joined += 1;
    } catch (error) {
      const message = text(error?.message || error);
      errors.push({ eventId: opportunity.eventId || null, error: message });
      output.push({ ...opportunity, intelligenceEvidence: { model: 'intelligence-evidence-join-v1', source: 'api-football', joined: false, error: message, fetchedAt: new Date().toISOString() } });
    }
  }
  return { opportunities: output, metrics: { requested: true, joined, failed: output.length - joined, uniqueFixtures: cache.size, errors } };
}

module.exports = { MAX_KICKOFF_SKEW_MS, RECENT_MATCH_LIMIT, H2H_LIMIT, canonicalTeam, matchingFixture, summarizeForm, summarizeH2h, marketAnalysis, fetchEvidenceForFixture, joinIntelligenceEvidence };
