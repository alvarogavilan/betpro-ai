import { evaluateMemoryCommitteeEvidence } from './memory-committee-engine.js';

const MODEL = 'auditable-pick-proposal-v1';

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function hoursUntil(kickoffAt, now = new Date()) {
  const kickoff = new Date(kickoffAt);
  if (Number.isNaN(kickoff.getTime())) return null;
  return (kickoff.getTime() - now.getTime()) / 3600000;
}

export function buildAuditablePickProposal(input = {}) {
  const candidate = input.candidate || {};
  const now = input.now ? new Date(input.now) : new Date();
  const committee = evaluateMemoryCommitteeEvidence({
    query: candidate,
    memories: input.memories,
    sportsThesis: input.sportsThesis,
    dataQualityScore: input.dataQualityScore,
    minimumSample: input.minimumSample,
    minimumSimilarity: input.minimumSimilarity,
    minimumWinRate: input.minimumWinRate,
    minimumDataQuality: input.minimumDataQuality,
    limit: input.limit
  });

  const untilKickoff = candidate.liveMode === true ? null : hoursUntil(candidate.kickoffAt, now);
  const blockers = [
    ...committee.blockers,
    ...(text(candidate.fixtureId) ? [] : ['FIXTURE_ID_REQUIRED']),
    ...(text(candidate.market) ? [] : ['MARKET_REQUIRED']),
    ...(text(candidate.selection) ? [] : ['SELECTION_REQUIRED']),
    ...(number(candidate.odds, 0) > 1 ? [] : ['VALID_ODDS_REQUIRED']),
    ...(candidate.liveMode === true ? [] : (
      untilKickoff !== null && untilKickoff >= 0 && untilKickoff <= 24
        ? []
        : ['PREMATCH_WINDOW_EXCEEDED']
    ))
  ];

  const readyForHumanReview = blockers.length === 0;
  const proposalId = readyForHumanReview
    ? `${candidate.fixtureId}:${candidate.market}:${candidate.selection}`
    : null;

  return {
    model: MODEL,
    proposalId,
    status: readyForHumanReview ? 'PENDING_HUMAN_REVIEW' : 'BLOCKED',
    fixtureId: candidate.fixtureId || null,
    competitionId: candidate.competitionId || null,
    liveMode: candidate.liveMode === true,
    kickoffAt: candidate.kickoffAt || null,
    hoursUntilKickoff: untilKickoff === null ? null : Math.round(untilKickoff * 100) / 100,
    market: candidate.market || null,
    selection: candidate.selection || null,
    odds: number(candidate.odds, null),
    sportsThesis: text(input.sportsThesis) || null,
    committee,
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
