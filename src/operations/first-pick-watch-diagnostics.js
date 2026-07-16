const STAGES = Object.freeze({
  READINESS: 'READINESS',
  BET365_RADAR: 'BET365_RADAR',
  CONTEXTUAL_PROPOSAL: 'CONTEXTUAL_PROPOSAL',
  SHADOW_LEDGER: 'SHADOW_LEDGER',
  READY: 'READY_FOR_HUMAN_REVIEW'
});

function list(value) {
  return Array.isArray(value) ? value.filter(Boolean).map(String) : [];
}

function first(...values) {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
}

export function diagnoseFirstPickWatch(input = {}) {
  const readiness = input.readiness || {};
  const scan = input.scan || input.verifiedScan || {};
  const proposal = input.proposal || input.contextualProposal || {};
  const ledger = input.ledger || input.shadowLedger || {};

  const readinessBlockers = list(readiness.blockers);
  if (readiness.ready !== true || readinessBlockers.length) {
    return {
      ready: false,
      stage: STAGES.READINESS,
      blocker: first(readinessBlockers[0], readiness.error, 'READINESS_NOT_READY'),
      nextAction: 'Resolve production readiness before scanning candidates.'
    };
  }

  const candidates = Array.isArray(scan.verifiedCandidates) ? scan.verifiedCandidates : [];
  if (!candidates.length) {
    return {
      ready: false,
      stage: STAGES.BET365_RADAR,
      blocker: first(scan.blocker, scan.reason, 'NO_BET365_VERIFIED_CANDIDATE'),
      nextAction: 'Inspect radar coverage, live fixtures and fresh Bet365 market joins.'
    };
  }

  const proposalBlockers = list(proposal.blockers || proposal.reasons);
  if (proposal.ok !== true || proposal?.proposal?.status !== 'PENDING_HUMAN_REVIEW') {
    return {
      ready: false,
      stage: STAGES.CONTEXTUAL_PROPOSAL,
      blocker: first(proposalBlockers[0], proposal.error, 'CONTEXTUAL_PROPOSAL_BLOCKED'),
      nextAction: 'Complete historical, sporting and market evidence or resolve committee vetoes.'
    };
  }

  const ledgerState = first(ledger.state, ledger.status, ledger.record?.state).toUpperCase();
  const ledgerAccepted = ledger.ok === true || ledger.created === true || ledger.duplicate === true ||
    ['SHADOW_PENDING_HUMAN_REVIEW', 'PENDING_HUMAN_REVIEW'].includes(ledgerState);

  if (!ledgerAccepted) {
    return {
      ready: false,
      stage: STAGES.SHADOW_LEDGER,
      blocker: first(list(ledger.blockers)[0], ledger.error, 'SHADOW_LEDGER_NOT_PERSISTED'),
      nextAction: 'Repair immutable shadow persistence while preserving human review.'
    };
  }

  return {
    ready: true,
    stage: STAGES.READY,
    blocker: null,
    nextAction: 'Present the candidate for human review and prepare disabled Telegram and X drafts.'
  };
}

export { STAGES };
export default { diagnoseFirstPickWatch, STAGES };
