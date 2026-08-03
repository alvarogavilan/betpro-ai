import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildMarketScanCoverageReport } from '../src/operations/market-scan-coverage-report.js';
import { selectWatcherPrematchPick } from './first-pick-prematch-selector.mjs';

function text(value) { return String(value ?? '').trim(); }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
function array(value) { return Array.isArray(value) ? value : []; }

function firstArray(...values) {
  return values.find((value) => Array.isArray(value)) || [];
}

export function buildWatcherCoverageReport(readiness = {}, now = new Date().toISOString()) {
  const sourceEvents = firstArray(
    readiness.events,
    readiness.candidates,
    readiness.opportunities,
    readiness?.normalization?.events,
    readiness?.metrics?.events,
    readiness?.metrics?.remoteEvents,
    readiness?.provider?.events
  );
  const events = sourceEvents.map((entry) => {
    const event = object(entry) || {};
    const pick = object(event.bestPick) || object(event.pick) || event;
    const fixture = object(pick.fixture) || object(event.fixture) || {};
    const market = object(pick.market) || object(event.market) || {};
    const odds = object(pick.odds) || object(event.odds) || {};
    const committee = object(pick.committee) || object(event.committee) || {};
    const kickoff = Date.parse(fixture.kickoff || event.kickoff || event.commence_time || '');
    const evaluatedAt = Date.parse(now);
    const hoursToKickoff = Number.isFinite(kickoff) && Number.isFinite(evaluatedAt)
      ? (kickoff - evaluatedAt) / 36e5
      : null;
    return {
      competition: text(event.competition || event.league || fixture.competition),
      markets: array(event.markets).length ? event.markets : [market.name || event.market].filter(Boolean),
      within24Hours: event.within24Hours === true || (hoursToKickoff !== null && hoursToKickoff >= 0 && hoursToKickoff <= 24),
      bet365Verified: event.bet365Verified === true || (
        text(odds.referenceBookmaker).toLowerCase() === 'bet365' && odds.referenceBookmakerVerified === true
      ),
      committeeApproved: event.committeeApproved === true || committee.approved === true,
      state: text(event.state || event.status || pick.status),
      blockers: array(event.blockers).length ? event.blockers : array(pick.blockers)
    };
  });

  const bestPick = object(readiness.bestPick);
  if (bestPick && !events.length) {
    const odds = object(bestPick.odds) || {};
    const committee = object(bestPick.committee) || {};
    events.push({
      competition: text(bestPick.competition || bestPick.fixture?.competition),
      markets: [bestPick.market?.name || bestPick.market].filter(Boolean),
      within24Hours: true,
      bet365Verified: text(odds.referenceBookmaker).toLowerCase() === 'bet365' && odds.referenceBookmakerVerified === true,
      committeeApproved: committee.approved === true,
      state: readiness.ready === true ? 'PENDING_HUMAN_REVIEW' : text(bestPick.status),
      blockers: array(readiness.blockers)
    });
  }

  return buildMarketScanCoverageReport({
    source: readiness.source || readiness.provider?.name || 'remote',
    scannedAt: now,
    events,
    providerReturned: readiness.providerReturned ?? readiness.metrics?.providerReturned ?? sourceEvents.length,
    totalKnownToday: readiness.totalKnownToday ?? readiness.coverage?.totalKnownToday ?? readiness.metrics?.totalKnownToday
  });
}

export function buildShadowLedgerRequest(readiness = {}, now = new Date().toISOString()) {
  const blockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
  const watcherSelection = selectWatcherPrematchPick(readiness, now);
  const pick = watcherSelection.pick;
  const selectionBlockers = array(watcherSelection.blockers);
  if (readiness.ready !== true || blockers.length || selectionBlockers.length || !pick) {
    return {
      ready: false,
      diagnostic: {
        ready: false,
        stage: !pick ? 'CONTEXTUAL_PROPOSAL' : 'READINESS',
        blockers: blockers.length ? blockers : selectionBlockers.length ? selectionBlockers : ['NO_BEST_PICK'],
        intelligenceEvidence: readiness?.normalization?.consensus?.intelligenceEvidence ?? readiness?.metrics?.consensus?.intelligenceEvidence ?? null,
        bet365Reference: readiness?.normalization?.consensus?.bet365Reference ?? readiness?.metrics?.consensus?.bet365Reference ?? null,
        prematchMultimarketSelection: watcherSelection.selection,
        blockedCandidates: array(readiness.blockedCandidates).slice(0, 5)
      }
    };
  }

  const dossier = object(pick.dossier) || object(pick.source?.matchDossier);
  const evidence = object(dossier?.evidence) || {};
  const committee = object(pick.committee) || object(dossier?.committee);
  const legacyCandidate = object(pick.candidate) || object(pick.opportunity) || {};
  const fixture = object(pick.fixture) || {};
  const market = object(pick.market) || {};
  const odds = object(pick.odds) || {};

  const candidate = {
    ...legacyCandidate,
    fixtureId: text(legacyCandidate.fixtureId || legacyCandidate.id || pick.fixtureId || pick.eventId || dossier?.eventId),
    homeTeam: text(legacyCandidate.homeTeam || legacyCandidate.home || pick.homeTeam || pick.home || fixture.home || dossier?.homeTeam),
    awayTeam: text(legacyCandidate.awayTeam || legacyCandidate.away || pick.awayTeam || pick.away || fixture.away || dossier?.awayTeam),
    market: text(legacyCandidate.market || dossier?.market || market.name || pick.market),
    selection: text(legacyCandidate.selection || legacyCandidate.pick || dossier?.selection || pick.source?.opportunity?.selection || market.selection || pick.selection),
    line: legacyCandidate.line ?? market.line ?? pick.line ?? null,
    odds: legacyCandidate.odds ?? odds.referenceBookmakerOdd ?? odds.price ?? pick.bet365Odds ?? pick.odds ?? null,
    modelProbability: legacyCandidate.modelProbability ?? pick.modelProbability ?? null,
    edge: legacyCandidate.edge ?? pick.edge ?? null,
    expectedValue: legacyCandidate.expectedValue ?? pick.expectedValue ?? null,
    bet365Verified: legacyCandidate.bet365Verified === true || pick.bet365Verified === true || (
      text(odds.referenceBookmaker).toLowerCase() === 'bet365' && odds.referenceBookmakerVerified === true
    )
  };

  const historicalContext = pick.historicalContext ?? legacyCandidate.historicalContext ?? evidence.historical ?? pick.evidence?.historical ?? null;
  const sportingAnalysis = pick.sportingAnalysis ?? legacyCandidate.sportingAnalysis ?? evidence.sporting ?? pick.evidence?.sporting ?? null;
  const marketAnalysis = pick.marketAnalysis ?? legacyCandidate.marketAnalysis ?? evidence.market ?? pick.evidence?.market ?? null;
  const sportsThesis = text(
    pick.sportsThesis || pick.sportingThesis || legacyCandidate.sportsThesis || legacyCandidate.sportingThesis ||
    committee?.thesis || pick.explanation?.grounded?.summary
  );
  const risks = Array.isArray(pick.risks) ? pick.risks : Array.isArray(committee?.risks) ? committee.risks : [];

  const missing = [];
  if (!candidate.fixtureId) missing.push('FIXTURE_ID_REQUIRED');
  if (!candidate.homeTeam || !candidate.awayTeam) missing.push('TEAMS_REQUIRED');
  if (!candidate.market || !candidate.selection) missing.push('MARKET_SELECTION_REQUIRED');
  if (candidate.bet365Verified !== true) missing.push('BET365_VERIFICATION_REQUIRED');
  if (!historicalContext) missing.push('MISSING_HISTORICAL_EVIDENCE');
  if (!sportingAnalysis || !sportsThesis) missing.push('MISSING_SPORTING_EVIDENCE');
  if (!marketAnalysis) missing.push('MISSING_MARKET_EVIDENCE');
  if (committee?.approved !== true) missing.push('COMMITTEE_APPROVAL_REQUIRED');

  if (missing.length) {
    return { ready: false, diagnostic: { ready: false, stage: 'CANONICAL_PICK_NORMALIZATION', blockers: missing, pick, prematchMultimarketSelection: watcherSelection.selection, blockedCandidates: array(readiness.blockedCandidates).slice(0, 5) } };
  }

  const proposal = {
    ...pick,
    status: 'PENDING_HUMAN_REVIEW',
    candidate,
    historicalContext,
    sportingAnalysis,
    marketAnalysis,
    sportsThesis,
    risks,
    committee,
    marketIntelligence: pick.marketIntelligence ?? (watcherSelection.selection ? {
      strategy: 'PREMATCH_MULTIMARKET_EXPECTED_VALUE_RANKING',
      evaluatedCount: watcherSelection.selection.evaluatedCount,
      eligibleCount: watcherSelection.selection.eligibleCount,
      discardedMarkets: watcherSelection.selection.discarded
    } : null),
    discardedMarkets: pick.discardedMarkets ?? watcherSelection.selection?.discarded ?? [],
    safety: { ...(pick.safety || {}), humanReviewRequired: true },
    externalEffectsExecuted: false
  };
  const evidenceHash = pick.evidenceHash || `sha256:${crypto.createHash('sha256').update(JSON.stringify({
    fixtureId: candidate.fixtureId,
    market: candidate.market,
    selection: candidate.selection,
    line: candidate.line,
    odds: candidate.odds,
    modelProbability: candidate.modelProbability,
    historicalContext,
    sportingAnalysis,
    marketAnalysis,
    sportsThesis,
    risks,
    committee
  })).digest('hex')}`;

  return {
    ready: true,
    selectedPick: pick,
    prematchMultimarketSelection: watcherSelection.selection,
    request: { proposal, evidenceHash, observedAt: now, now, humanReviewApproved: false }
  };
}

function runCli() {
  const readiness = JSON.parse(fs.readFileSync('readiness.json', 'utf8'));
  fs.writeFileSync('market-scan-coverage.json', JSON.stringify(buildWatcherCoverageReport(readiness), null, 2));
  const result = buildShadowLedgerRequest(readiness);
  if (!result.ready) {
    fs.writeFileSync('first-pick-diagnostic.json', JSON.stringify(result.diagnostic, null, 2));
    process.exitCode = result.diagnostic.stage === 'READINESS' || result.diagnostic.stage === 'CONTEXTUAL_PROPOSAL' ? 21 : 22;
    return;
  }
  fs.writeFileSync('selected-enriched-pick.json', JSON.stringify(result.selectedPick, null, 2));
  fs.writeFileSync('prematch-multimarket-selection.json', JSON.stringify(result.prematchMultimarketSelection, null, 2));
  fs.writeFileSync('shadow-ledger-request.json', JSON.stringify(result.request, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) runCli();
