import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

function text(value) { return String(value ?? '').trim(); }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }

export function buildShadowLedgerRequest(readiness = {}, now = new Date().toISOString()) {
  const blockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
  const pick = readiness.bestPick;
  if (readiness.ready !== true || blockers.length || !pick) {
    return {
      ready: false,
      diagnostic: {
        ready: false,
        stage: !pick ? 'CONTEXTUAL_PROPOSAL' : 'READINESS',
        blockers: blockers.length ? blockers : ['NO_BEST_PICK'],
        intelligenceEvidence: readiness?.normalization?.consensus?.intelligenceEvidence ?? readiness?.metrics?.consensus?.intelligenceEvidence ?? null,
        bet365Reference: readiness?.normalization?.consensus?.bet365Reference ?? readiness?.metrics?.consensus?.bet365Reference ?? null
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
    fixtureId: text(legacyCandidate.fixtureId || legacyCandidate.id || pick.eventId || dossier?.eventId),
    homeTeam: text(legacyCandidate.homeTeam || legacyCandidate.home || fixture.home || dossier?.homeTeam),
    awayTeam: text(legacyCandidate.awayTeam || legacyCandidate.away || fixture.away || dossier?.awayTeam),
    market: text(legacyCandidate.market || dossier?.market || market.name),
    selection: text(legacyCandidate.selection || legacyCandidate.pick || dossier?.selection || pick.source?.opportunity?.selection || market.selection),
    odds: legacyCandidate.odds ?? odds.referenceBookmakerOdd ?? odds.price ?? null,
    bet365Verified: legacyCandidate.bet365Verified === true || (
      text(odds.referenceBookmaker).toLowerCase() === 'bet365' && odds.referenceBookmakerVerified === true
    )
  };

  const historicalContext = pick.historicalContext ?? legacyCandidate.historicalContext ?? evidence.historical ?? null;
  const sportingAnalysis = pick.sportingAnalysis ?? legacyCandidate.sportingAnalysis ?? evidence.sporting ?? null;
  const marketAnalysis = pick.marketAnalysis ?? legacyCandidate.marketAnalysis ?? evidence.market ?? null;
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
    return { ready: false, diagnostic: { ready: false, stage: 'CANONICAL_PICK_NORMALIZATION', blockers: missing, pick } };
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
    safety: { ...(pick.safety || {}), humanReviewRequired: true },
    externalEffectsExecuted: false
  };
  const evidenceHash = pick.evidenceHash || `sha256:${crypto.createHash('sha256').update(JSON.stringify({
    fixtureId: candidate.fixtureId,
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
    request: { proposal, evidenceHash, now, humanReviewApproved: false }
  };
}

function runCli() {
  const readiness = JSON.parse(fs.readFileSync('readiness.json', 'utf8'));
  const result = buildShadowLedgerRequest(readiness);
  if (!result.ready) {
    fs.writeFileSync('first-pick-diagnostic.json', JSON.stringify(result.diagnostic, null, 2));
    process.exitCode = result.diagnostic.stage === 'READINESS' || result.diagnostic.stage === 'CONTEXTUAL_PROPOSAL' ? 21 : 22;
    return;
  }
  fs.writeFileSync('selected-enriched-pick.json', JSON.stringify(result.selectedPick, null, 2));
  fs.writeFileSync('shadow-ledger-request.json', JSON.stringify(result.request, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) runCli();
