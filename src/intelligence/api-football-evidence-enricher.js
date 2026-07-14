const MAX_FIXTURE_SKEW_MS = 60 * 60 * 1000;

function clean(value) { return String(value || '').trim(); }
function canonicalTeam(value) {
  return clean(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|cd|ud|sv|vfb|tsv|mtk|bk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function apiBase(env = {}) {
  const configured = clean(env.BETPRO_API_FOOTBALL_URL);
  if (!configured) return 'https://v3.football.api-sports.io';
  const url = new URL(configured);
  return `${url.protocol}//${url.host}`;
}
async function fetchJson(url, env = {}, fetchImpl = fetch) {
  const key = clean(env.BETPRO_API_FOOTBALL_KEY);
  if (!key) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_KEY');
  const response = await fetchImpl(url, { headers: { accept: 'application/json', 'x-apisports-key': key } });
  if (!response?.ok) throw new Error(`api_football_evidence_http_${response?.status || 'unknown'}`);
  return response.json().catch(() => { throw new Error('api_football_evidence_invalid_json'); });
}
function sameFixture(event = {}, row = {}) {
  const fixture = row.fixture || {};
  const teams = row.teams || {};
  const eventKickoff = Date.parse(event.kickoff || event.startTime || '');
  const rowKickoff = Date.parse(fixture.date || '');
  return canonicalTeam(event.homeTeam || event.home) === canonicalTeam(teams.home?.name)
    && canonicalTeam(event.awayTeam || event.away) === canonicalTeam(teams.away?.name)
    && Number.isFinite(eventKickoff)
    && Number.isFinite(rowKickoff)
    && Math.abs(eventKickoff - rowKickoff) <= MAX_FIXTURE_SKEW_MS;
}
function predictionRecord(payload = {}) {
  const rows = Array.isArray(payload.response) ? payload.response : [];
  return rows[0] || null;
}
function buildMarketEvidence(event = {}) {
  const trace = event.consensusTrace || {};
  const quotes = Array.isArray(event.availableOdds) ? event.availableOdds : [];
  const bet365 = quotes.find(row => clean(row.bookmaker).toLowerCase().replace(/[^a-z0-9]/g, '') === 'bet365') || null;
  return {
    model: trace.model || 'market-consensus-v1',
    validBookmakers: trace.validBookmakers || quotes.length,
    consensusProbabilityPct: trace.consensusProbabilityPct ?? event.modelProbabilityPct ?? null,
    dispersionPct: trace.dispersionPct ?? null,
    rangePct: trace.rangePct ?? null,
    fairOdd: event.fairOdd ?? null,
    expectedValuePct: event.expectedValue ?? null,
    expectedEdgePct: event.expectedEdge ?? null,
    bet365Reference: bet365
  };
}
function buildEvidence(event = {}, prediction = {}) {
  const predictions = prediction.predictions || {};
  const comparison = prediction.comparison || {};
  const teams = prediction.teams || {};
  const advice = clean(predictions.advice);
  const winner = clean(predictions.winner?.name);
  const comment = clean(predictions.winner?.comment);
  const thesis = [advice, winner ? `La proyección identifica a ${winner} como referencia principal.` : '', comment].filter(Boolean).join(' ');
  const risks = [
    'La predicción externa puede cambiar con alineaciones y noticias posteriores.',
    'La ventaja estimada depende de que la cuota Bet365 permanezca vigente.',
    'El consenso de mercado no garantiza resultado deportivo.'
  ];
  return {
    ...event,
    historicalContext: {
      source: 'api-football-predictions',
      fixtureId: prediction.fixture?.id || null,
      comparison,
      homeRecentForm: teams.home?.last_5 || null,
      awayRecentForm: teams.away?.last_5 || null
    },
    sportingAnalysis: {
      source: 'api-football-predictions',
      prediction: predictions,
      home: teams.home || null,
      away: teams.away || null
    },
    marketAnalysis: buildMarketEvidence(event),
    sportingThesis: thesis.length >= 40 ? thesis : 'El análisis deportivo externo está disponible, pero no aporta una tesis suficientemente concreta para superar el comité.',
    risks,
    intelligenceEvidenceSource: 'api-football-predictions'
  };
}
async function enrichOne(event, env = {}, fetchImpl = fetch) {
  const kickoff = new Date(event.kickoff || event.startTime || '');
  if (!Number.isFinite(kickoff.getTime())) return { event, enriched: false, reason: 'invalid_kickoff' };
  const date = kickoff.toISOString().slice(0, 10);
  const base = apiBase(env);
  const fixturesUrl = new URL('/fixtures', base);
  fixturesUrl.searchParams.set('date', date);
  fixturesUrl.searchParams.set('timezone', 'UTC');
  const fixturesPayload = await fetchJson(fixturesUrl.toString(), env, fetchImpl);
  const fixtureRows = Array.isArray(fixturesPayload.response) ? fixturesPayload.response : [];
  const match = fixtureRows.find(row => sameFixture(event, row));
  if (!match?.fixture?.id) return { event, enriched: false, reason: 'fixture_not_found' };
  const predictionUrl = new URL('/predictions', base);
  predictionUrl.searchParams.set('fixture', String(match.fixture.id));
  const predictionPayload = await fetchJson(predictionUrl.toString(), env, fetchImpl);
  const prediction = predictionRecord(predictionPayload);
  if (!prediction) return { event, enriched: false, reason: 'prediction_not_found' };
  return { event: buildEvidence(event, prediction), enriched: true, reason: null };
}
async function enrichWithApiFootballEvidence(events = [], env = {}, fetchImpl = fetch) {
  const output = [];
  const diagnostics = [];
  for (const event of events) {
    try {
      const result = await enrichOne(event, env, fetchImpl);
      output.push(result.event);
      diagnostics.push({ eventId: event.eventId, enriched: result.enriched, reason: result.reason });
    } catch (error) {
      output.push(event);
      diagnostics.push({ eventId: event.eventId, enriched: false, reason: clean(error?.message || error) });
    }
  }
  return { events: output, diagnostics, enriched: diagnostics.filter(row => row.enriched).length };
}

module.exports = { MAX_FIXTURE_SKEW_MS, canonicalTeam, sameFixture, buildMarketEvidence, buildEvidence, enrichOne, enrichWithApiFootballEvidence };
