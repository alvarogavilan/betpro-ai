import { evaluateMemoryCommitteeEvidence } from './memory-committee-engine.js';
import { evaluateDataReliability } from './data-reliability-engine.js';
import contextualEngine from './contextual-football-intelligence.js';

const { evaluateContextualIntelligence } = contextualEngine;
const MODEL = 'auditable-pick-proposal-v3';

function number(value, fallback = 0) {
  if (value === null || value === undefined || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function timestamp(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function hoursUntil(kickoffAt, now = new Date()) {
  const kickoff = timestamp(kickoffAt);
  if (!kickoff) return null;
  return (kickoff.getTime() - now.getTime()) / 3600000;
}

function uniqueBlockers(values = []) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))];
}

export function buildAuditablePickProposal(input = {}) {
  const candidate = input.candidate || {};
  const parsedNow = timestamp(input.now);
  const now = parsedNow || new Date();
  const observedAt = timestamp(candidate.observedAt);
  const observedAgeSeconds = observedAt ? (now.getTime() - observedAt.getTime()) / 1000 : null;
  const maximumLiveAgeSeconds = Math.max(1, Math.floor(number(input.maximumLiveAgeSeconds, 120)));

  const dataReliability = evaluateDataReliability({
    snapshot: candidate,
    now: now.toISOString(),
    maximumLiveAgeSeconds,
    minimumReliabilityScore: input.minimumReliabilityScore,
    providerAgreementScore: input.providerAgreementScore,
    historicalQualityScore: input.historicalQualityScore,
    dataQualityScore: input.dataQualityScore
  });

  const committee = evaluateMemoryCommitteeEvidence({
    query: candidate,
    memories: input.memories,
    sportsThesis: input.sportsThesis,
    dataQualityScore: input.dataQualityScore,
    minimumSample: input.minimumSample,
    minimumSimilarity: input.minimumSimilarity,
    minimumWinRate: input.minimumWinRate,
    minimumDataQuality: input.minimumDataQuality,
    limit: input.limit,
    dataReliability
  });

  const contextualSignals = Array.isArray(input.contextualSignals) ? input.contextualSignals : [];
  const contextualIntelligence = evaluateContextualIntelligence({ signals: contextualSignals }, now.getTime());
  const contextualBlockers = contextualSignals.length > 0 ? contextualIntelligence.blockers : [];

  const untilKickoff = candidate.liveMode === true ? null : hoursUntil(candidate.kickoffAt, now);
  const liveMinute = number(candidate.minute, -1);
  const blockers = uniqueBlockers([
    ...dataReliability.blockers,
    ...committee.blockers,
    ...contextualBlockers,
    ...(text(candidate.fixtureId) ? [] : ['FIXTURE_ID_REQUIRED']),
    ...(text(candidate.market) ? [] : ['MARKET_REQUIRED']),
    ...(text(candidate.selection) ? [] : ['SELECTION_REQUIRED']),
    ...(number(candidate.odds, 0) > 1 ? [] : ['VALID_ODDS_REQUIRED']),
    ...(observedAt && observedAgeSeconds !== null && observedAgeSeconds >= 0 ? [] : ['OBSERVED_AT_REQUIRED']),
    ...(candidate.liveMode === true
      ? [
          ...(liveMinute >= 1 && liveMinute <= 130 ? [] : ['LIVE_MINUTE_REQUIRED']),
          ...(observedAgeSeconds !== null && observedAgeSeconds <= maximumLiveAgeSeconds
            ? []
            : ['LIVE_EVIDENCE_STALE'])
        ]
      : (
          untilKickoff !== null && untilKickoff >= 0 && untilKickoff <= 24
            ? []
            : ['PREMATCH_WINDOW_EXCEEDED']
        ))
  ]);

  const readyForHumanReview = dataReliability.reliable === true
    && committee.vetoed === false
    && contextualBlockers.length === 0
    && blockers.length === 0;
  const proposalId = readyForHumanReview
    ? `${candidate.fixtureId}:${candidate.market}:${candidate.selection}:${candidate.liveMode === true ? 'live' : 'prematch'}:${observedAt.toISOString()}`
    : null;

  return {
    model: MODEL,
    proposalId,
    status: readyForHumanReview ? 'PENDING_HUMAN_REVIEW' : 'BLOCKED',
    fixtureId: candidate.fixtureId || null,
    competitionId: candidate.competitionId || null,
    liveMode: candidate.liveMode === true,
    kickoffAt: candidate.kickoffAt || null,
    observedAt: observedAt ? observedAt.toISOString() : null,
    observedAgeSeconds: observedAgeSeconds === null ? null : Math.round(observedAgeSeconds * 100) / 100,
    hoursUntilKickoff: untilKickoff === null ? null : Math.round(untilKickoff * 100) / 100,
    market: candidate.market || null,
    selection: candidate.selection || null,
    odds: number(candidate.odds, null),
    sportsThesis: text(input.sportsThesis) || null,
    dataReliability,
    committee,
    contextualIntelligence,
    blockers,
    readyForHumanReview,
    humanReviewRequired: true,
    humanDecision: null,
    publicationAuthorized: false,
    executionAuthorized: false,
    safety: {
      telegram: false,
      x: false,
      betting: false,
      payments: false
    },
    audit: {
      createdAt: now.toISOString(),
      source: input.source || 'internal',
      immutableUntilHumanDecision: true
    }
  };
}

export const AUDITABLE_PICK_PROPOSAL = Object.freeze({ MODEL });