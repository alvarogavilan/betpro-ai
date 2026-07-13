import { buildFootballMemoryRecord } from './football-memory-engine.js';
import { buildAuditablePickProposal } from './auditable-pick-proposal.js';

const MODEL = 'controlled-pick-runner-v1';

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function unique(values = []) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeMemoryRows(rows = []) {
  return list(rows)
    .map((row) => buildFootballMemoryRecord(object(row)))
    .filter((row) => row.memoryId && row.bet365Verified === true);
}

export function runControlledPickPipeline(input = {}) {
  const mode = text(input.mode);
  const fixtureOnly = mode === 'fixture';
  const candidate = object(input.candidate);
  const memories = normalizeMemoryRows(input.historicalRows);
  const runnerBlockers = [
    ...(fixtureOnly ? [] : ['FIXTURE_MODE_REQUIRED']),
    ...(candidate && Object.keys(candidate).length > 0 ? [] : ['CANDIDATE_REQUIRED']),
    ...(list(input.historicalRows).length > 0 ? [] : ['HISTORICAL_ROWS_REQUIRED'])
  ];

  const proposal = buildAuditablePickProposal({
    candidate,
    memories,
    sportsThesis: input.sportsThesis,
    dataQualityScore: input.dataQualityScore,
    providerAgreementScore: input.providerAgreementScore,
    historicalQualityScore: input.historicalQualityScore,
    minimumReliabilityScore: input.minimumReliabilityScore,
    minimumSample: input.minimumSample,
    minimumSimilarity: input.minimumSimilarity,
    minimumWinRate: input.minimumWinRate,
    minimumDataQuality: input.minimumDataQuality,
    maximumLiveAgeSeconds: input.maximumLiveAgeSeconds,
    now: input.now,
    source: 'controlled-fixture-runner'
  });

  const blockers = unique([...runnerBlockers, ...proposal.blockers]);
  const ready = fixtureOnly && blockers.length === 0 && proposal.status === 'PENDING_HUMAN_REVIEW';

  return {
    model: MODEL,
    mode,
    ready,
    status: ready ? 'PENDING_HUMAN_REVIEW' : 'BLOCKED',
    blockers,
    stages: {
      inputAccepted: runnerBlockers.length === 0,
      memoriesNormalized: memories.length,
      dataReliabilityPassed: proposal.dataReliability?.reliable === true,
      committeePassed: proposal.committee?.vetoed === false,
      proposalBuilt: proposal.status === 'PENDING_HUMAN_REVIEW'
    },
    proposal,
    trace: {
      candidateFixtureId: candidate.fixtureId || null,
      historicalRowsReceived: list(input.historicalRows).length,
      historicalMemoriesAccepted: memories.length,
      externalProviderCalled: false,
      kvWritten: false,
      generatedAt: proposal.audit?.createdAt || new Date().toISOString()
    },
    externalEffectsExecuted: false,
    safety: {
      fixtureOnly: true,
      publish: false,
      telegram: false,
      x: false,
      betting: false,
      payments: false,
      humanReviewRequired: true
    }
  };
}

export const CONTROLLED_PICK_RUNNER = Object.freeze({ MODEL });
