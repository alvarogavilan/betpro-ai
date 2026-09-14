const { evaluateLastMinuteIntelligence } = require('./last-minute-intelligence');

const REQUIRED_PREMATCH_EVIDENCE = ['historical', 'sporting', 'market'];
const REQUIRED_LIVE_EVIDENCE = ['historical', 'sporting', 'market', 'live'];

function text(value) { return String(value || '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
function finite(value) { const number = Number(value); return Number.isFinite(number) ? number : null; }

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
    news: object(event.newsIntelligence || event.newsContext || event.lastMinuteIntelligence),
    backtest: object(event.backtestConfidence)
  };
}

// 2026-09-14 (explicit CEO request: "fortalecer el laboratorio de pruebas... que aporte más
// seguridad"). football-backtest-ensemble.js's lookupBacktestConfidence() result -- if the caller
// attached one -- is read here. This is an ADDITIVE gate: a market/competition this ensemble has
// never measured (`covered:false`, or nothing attached at all yet) or hasn't yet accumulated
// enough real trials for (`evidenceReady:false`) is treated as not-yet-measured, never as a
// failure -- otherwise a partial rollout would silently block every pick in every market it
// simply hasn't gotten to yet, which is exactly the kind of fabricated confidence (in either
// direction) the whole system exists to avoid. It only ever vetoes once there is real,
// sufficiently-sampled evidence that the independent model variants do NOT unanimously confirm
// this market/competition beats chance.
function backtestConfidenceValid(value) {
  if (!value || typeof value !== 'object' || value.covered !== true) {
    return { approved: true, reason: 'This market/competition has no backtest ensemble coverage yet; treated as not-yet-measured, never as a failure.' };
  }
  if (value.evidenceReady !== true) {
    return { approved: true, reason: 'The backtest ensemble has not yet accumulated the minimum real sample for this market/competition; treated as not-yet-measured, never as a failure.' };
  }
  return {
    approved: value.ensembleConfirmed === true,
    reason: value.ensembleConfirmed === true
      ? 'Every independent model variant in the backtest ensemble confirms historical calibration above chance for this market/competition.'
      : 'The backtest ensemble has enough real sample, but at least one independent model variant does not confirm reliable historical calibration for this market/competition.'
  };
}

function hasEvidence(value) {
  return !!value && Object.keys(value).length > 0;
}

function positiveCount(value) {
  return finite(value) !== null && finite(value) > 0;
}

function historicalEvidenceValid(value) {
  if (!hasEvidence(value)) return false;
  return positiveCount(value.headToHead?.matches)
    || positiveCount(value.recentMatches?.length)
    || positiveCount(value.sampleSize);
}

function sportingEvidenceValid(value) {
  if (!hasEvidence(value)) return false;
  return positiveCount(value.homeForm?.matches) && positiveCount(value.awayForm?.matches);
}

function marketEvidenceValid(value, event = {}) {
  if (!hasEvidence(value)) return false;
  const expectedMarket = text(event.market).toLowerCase();
  const expectedSelection = text(event.selection).toLowerCase();
  const actualMarket = text(value.market).toLowerCase();
  const actualSelection = text(value.selection).toLowerCase();
  const bet365Odd = finite(value.bet365Reference?.decimalOdd);
  return !!expectedMarket && !!expectedSelection
    && actualMarket === expectedMarket
    && actualSelection === expectedSelection
    && bet365Odd !== null && bet365Odd > 1;
}

function thesisMatchesSelection(thesis, event = {}) {
  const selection = text(event.selection).toLowerCase();
  return !!selection && text(thesis).toLowerCase().includes(selection);
}

function liveEvidenceValid(value) {
  if (!hasEvidence(value)) return false;
  return positiveCount(value.minute)
    || positiveCount(value.statistics?.length)
    || positiveCount(value.events?.length)
    || positiveCount(value.sampleSize);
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
  const lastMinuteIntelligence = evaluateLastMinuteIntelligence(event);
  const votes = [];

  const historicalApproved = historicalEvidenceValid(evidence.historical);
  votes.push(departmentDecision(
    'historical',
    historicalApproved,
    historicalApproved ? 'Historical sample available.' : 'Historical evidence is missing or has an empty sample.',
    evidence.historical,
    !historicalApproved
  ));

  const sportingApproved = sportingEvidenceValid(evidence.sporting)
    && thesis.length >= 40
    && thesisMatchesSelection(thesis, event);
  votes.push(departmentDecision(
    'sporting',
    sportingApproved,
    sportingApproved ? 'Selection-specific sporting thesis supported by non-empty form evidence.' : 'Sporting evidence is empty or the thesis does not match the candidate selection.',
    { thesis: thesis || null, analysis: evidence.sporting },
    !sportingApproved
  ));

  const marketApproved = marketEvidenceValid(evidence.market, event);
  votes.push(departmentDecision(
    'market',
    marketApproved,
    marketApproved ? 'Selection-specific market context and Bet365 price evidence available.' : 'Market evidence is missing, lacks Bet365, or belongs to another selection.',
    evidence.market,
    !marketApproved
  ));

  let liveApproved = true;
  if (mode === 'LIVE') {
    liveApproved = liveEvidenceValid(evidence.live);
    votes.push(departmentDecision(
      'live',
      liveApproved,
      liveApproved ? 'Current non-empty live statistics available.' : 'Current live statistics are missing or empty.',
      evidence.live,
      !liveApproved
    ));
  }

  const newsApproved = contradictions.length === 0 && lastMinuteIntelligence.ready;
  const newsReason = contradictions.length > 0
    ? 'Unresolved contradictory or adverse information detected.'
    : lastMinuteIntelligence.blockers.includes('VERIFIED_LAST_MINUTE_INVALIDATION')
      ? 'A fresh verified last-minute signal invalidates the candidate.'
      : lastMinuteIntelligence.blockers.includes('LAST_MINUTE_REEVALUATION_REQUIRED')
        ? 'A fresh material signal requires the candidate to be recalculated before publication.'
        : lastMinuteIntelligence.blockers.includes('LAST_MINUTE_SIGNAL_DISPUTED')
          ? 'A disputed last-minute signal remains unresolved.'
          : 'No unresolved verified last-minute contradiction; unverified rumours remain quarantined.';
  votes.push(departmentDecision(
    'news',
    newsApproved,
    newsReason,
    { context:evidence.news,lastMinuteIntelligence,contradictions },
    !newsApproved
  ));

  const devilApproved = risks.length > 0 && risks.every(risk => risk.length >= 8);
  votes.push(departmentDecision(
    'devils_advocate',
    devilApproved,
    devilApproved ? 'Material risks are explicitly documented.' : 'The candidate has not survived a meaningful risk challenge.',
    { risks },
    !devilApproved
  ));

  const backtestEvaluation = backtestConfidenceValid(evidence.backtest);
  votes.push(departmentDecision(
    'backtest_confidence',
    backtestEvaluation.approved,
    backtestEvaluation.reason,
    evidence.backtest,
    !backtestEvaluation.approved
  ));

  const evidenceValidity = {
    historical: historicalApproved,
    sporting: sportingApproved,
    market: marketApproved,
    live: liveApproved
  };
  const required = mode === 'LIVE' ? REQUIRED_LIVE_EVIDENCE : REQUIRED_PREMATCH_EVIDENCE;
  const missingEvidence = required.filter(key => !evidenceValidity[key]);
  const vetoes = votes.filter(vote => vote.veto).map(vote => vote.department);
  const approved = missingEvidence.length === 0 && vetoes.length === 0;

  return {
    model: 'betpro-committee-v2',
    mode,
    approved,
    votes,
    vetoes,
    missingEvidence,
    thesis: thesis || null,
    risks,
    lastMinuteIntelligence,
    generatedAt: new Date().toISOString()
  };
}

function buildMatchDossier(event = {}) {
  const committee = buildCommitteeDecision(event);
  const evidenceJoin = object(event.intelligenceEvidence);
  return {
    model: 'match-dossier-v2',
    eventId: text(event.eventId || event.id || event.fixtureId),
    competition: text(event.competition || event.league),
    kickoff: event.kickoff || event.startTime || event.fixture?.kickoff || null,
    homeTeam: text(event.homeTeam || event.home || event.fixture?.home),
    awayTeam: text(event.awayTeam || event.away || event.fixture?.away),
    market: text(event.market),
    selection: text(event.selection),
    mode: committee.mode,
    evidence: evidencePacket(event),
    evidenceJoin,
    lastMinuteIntelligence:committee.lastMinuteIntelligence,
    committee,
    sourceFreshness: event.sourceFreshness || event.freshness || evidenceJoin?.fetchedAt || null,
    createdAt: new Date().toISOString()
  };
}

module.exports = {
  buildMatchDossier,
  buildCommitteeDecision,
  eventMode,
  evidencePacket,
  hasEvidence,
  historicalEvidenceValid,
  sportingEvidenceValid,
  marketEvidenceValid,
  liveEvidenceValid,
  thesisMatchesSelection,
  backtestConfidenceValid
};