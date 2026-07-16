import { buildDistributionStaging } from './pick-distribution-staging.js';

function text(value) {
  return String(value ?? '').trim();
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function bridgeShadowRecordToDistribution(input = {}) {
  const record = input.record || input.shadowRecord || {};
  const proposal = record.proposal || input.proposal || {};
  const candidate = proposal.candidate || record.candidate || {};
  const blockers = [];

  const state = text(record.state || proposal.state).toUpperCase();
  const status = text(proposal.status || candidate.status).toUpperCase();
  const evidenceHash = text(record.evidenceHash || proposal.evidenceHash || input.evidenceHash);

  if (state && state !== 'SHADOW_PENDING_HUMAN_REVIEW') blockers.push('SHADOW_PENDING_HUMAN_REVIEW_REQUIRED');
  if (status !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (!evidenceHash) blockers.push('EVIDENCE_HASH_REQUIRED');
  if (record?.safety?.externalEffectsExecuted === true || proposal.externalEffectsExecuted === true) {
    blockers.push('EXTERNAL_EFFECTS_ALREADY_EXECUTED');
  }
  if (record?.safety?.humanReviewRequired === false || proposal?.safety?.humanReviewRequired === false) {
    blockers.push('HUMAN_REVIEW_INVARIANT_REQUIRED');
  }

  if (blockers.length) {
    return {
      ok: false,
      state: 'BLOCKED',
      blockers,
      staging: null
    };
  }

  const staging = buildDistributionStaging({
    pick: {
      pickId: text(record.id || record.pickId || proposal.id || proposal.pickId),
      fixtureId: text(candidate.fixtureId || proposal.fixtureId),
      homeTeam: text(candidate.homeTeam || proposal.homeTeam),
      awayTeam: text(candidate.awayTeam || proposal.awayTeam),
      market: text(candidate.market || proposal.market),
      selection: text(candidate.selection || proposal.selection),
      odds: number(candidate.odds ?? proposal.odds),
      status,
      evidenceHash,
      thesis: text(proposal.sportsThesis || proposal.thesis || candidate.sportsThesis || candidate.thesis),
      bet365Verified: candidate.bet365Verified === true || proposal.bet365Verified === true || record.bet365Verified === true,
      externalEffectsExecuted: false
    },
    approval: {},
    publish: false,
    telegramSend: false,
    xPublish: false
  });

  return {
    ok: staging.ok === true,
    state: staging.ok === true ? 'MULTICHANNEL_DRAFTS_STAGED' : 'BLOCKED',
    pickId: staging?.pick?.pickId || null,
    channels: staging.channels,
    releaseGate: staging.releaseGate,
    blockers: staging.blockers,
    staging
  };
}

export default { bridgeShadowRecordToDistribution };
