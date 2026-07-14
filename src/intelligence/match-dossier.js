const REQUIRED_PREMATCH_EVIDENCE = ['historical', 'sporting', 'market'];
const REQUIRED_LIVE_EVIDENCE = ['historical', 'sporting', 'market', 'live'];

function text(value) { return String(value || '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }

function eventMode(event = {}) {
  const status = text(event.status || event.type || event.fixture?.status).toUpperCase();
  return ['LIVE', 'IN_PROGRESS', 'IN-PLAY'].includes(status) ? 'LIVE' : 'PRE_MATCH';
}

function evidencePacket(event = {}) {
  return {
    historical: object(event.historicalContext || event.history || event.libraryContext),
    sporting: object(event.sportingAnalysis || event.sportingContext || event.analysis),
    market: object(event.marketAnalysis || event.marketContext),
    live: object(event.liveStats || event.statistics || event.fixture?.statistics),
    news: object(event.newsIntelligence || event.newsContext)
  };
}

function hasEvidence(value) {
  return !!value && Object.keys(value).length > 0;
}

function departmentDecision(name, approved, reason, evidence = null, veto = false) {
  return { department: name, approved: !!approved, veto: !!veto, reason: text(reason), evidence };
}

function buildCommitteeDecision(event = {}) {
  const mode = eventMode(event);
  const evidence = evidencePacket(event);
  const thesis = text(event.sportingThesis || event.thesis || event.explanation?.summary);
  const risks = list(event.risks || event.analysisRisks).map(text).filter(Boolean);
  const contradictions = list(event.contradictions || event.newsIntelligence?.contradictions);
  const votes = [];

  votes.push(departmentDecision(
    'historical',
    hasEvidence(evidence.historical),
    hasEvidence(evidence.historical) ? 'Historical context available.' : 'Persistent historical context missing.',
    evidence.historical,
    !hasEvidence(evidence.historical)
  ));

  const sportingApproved = hasEvidence(evidence.sporting) && thesis.length >= 40;
  votes.push(departmentDecision(
    'sporting',
    sportingApproved,
    sportingApproved ? 'Concrete sporting thesis supported by evidence.' : 'Sporting thesis or supporting analysis is insufficient.',
    { thesis: thesis || null, analysis: evidence.sporting },
    !sportingApproved
  ));

  votes.push(departmentDecision(
    'market',
    hasEvidence(evidence.market),
    hasEvidence(evidence.market) ? 'Market context and executable price evidence available.' : 'Market analysis missing.',
    evidence.market,
    !hasEvidence(evidence.market)
  ));

  if (mode === 'LIVE') {
    votes.push(departmentDecision(
      'live',
      hasEvidence(evidence.live),
      hasEvidence(evidence.live) ? 'Current live statistics available.' : 'Current live statistics missing.',
      evidence.live,
      !hasEvidence(evidence.live)
    ));
  }

  votes.push(departmentDecision(
    'news',
    contradictions.length === 0,
    contradictions.length === 0 ? 'No unresolved contradictory news.' : 'Unresolved contradictory or adverse information detected.',
    evidence.news,
    contradictions.length > 0
  ));

  const devilApproved = risks.length > 0 && risks.every(risk => risk.length >= 8);
  votes.push(departmentDecision(
    'devils_advocate',
    devilApproved,
    devilApproved ? 'Material risks are explicitly documented.' : 'The candidate has not survived a meaningful risk challenge.',
    { risks },
    !devilApproved
  ));

  const required = mode === 'LIVE' ? REQUIRED_LIVE_EVIDENCE : REQUIRED_PREMATCH_EVIDENCE;
  const missingEvidence = required.filter(key => !hasEvidence(evidence[key]));
  const vetoes = votes.filter(vote => vote.veto).map(vote => vote.department);
  const approved = missingEvidence.length === 0 && vetoes.length === 0;

  return {
    model: 'betpro-committee-v1',
    mode,
    approved,
    votes,
    vetoes,
    missingEvidence,
    thesis: thesis || null,
    risks,
    generatedAt: new Date().toISOString()
  };
}

function buildMatchDossier(event = {}) {
  const committee = buildCommitteeDecision(event);
  const evidenceJoin = object(event.intelligenceEvidence);
  return {
    model: 'match-dossier-v1',
    eventId: text(event.eventId || event.id || event.fixtureId),
    competition: text(event.competition || event.league),
    kickoff: event.kickoff || event.startTime || event.fixture?.kickoff || null,
    homeTeam: text(event.homeTeam || event.home || event.fixture?.home),
    awayTeam: text(event.awayTeam || event.away || event.fixture?.away),
    mode: committee.mode,
    evidence: evidencePacket(event),
    evidenceJoin,
    committee,
    sourceFreshness: event.sourceFreshness || event.freshness || evidenceJoin?.fetchedAt || null,
    createdAt: new Date().toISOString()
  };
}

module.exports = { buildMatchDossier, buildCommitteeDecision, eventMode, evidencePacket, hasEvidence };
