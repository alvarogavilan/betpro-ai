const PLANS = Object.freeze({
  READINESS: { priority: 100, owner: 'PLATFORM_RELIABILITY', action: 'Restore production readiness before scanning.' },
  BET365_RADAR: { priority: 90, owner: 'MARKET_DATA', action: 'Inspect fixture coverage, freshness and verified market joins.' },
  CONTEXTUAL_PROPOSAL: { priority: 80, owner: 'INTELLIGENCE_EVIDENCE', action: 'Complete historical, sporting and market evidence, then rerun committee review.' },
  SHADOW_LEDGER: { priority: 70, owner: 'SHADOW_OPERATIONS', action: 'Repair immutable persistence while preserving human review.' },
  READY_FOR_HUMAN_REVIEW: { priority: 0, owner: 'HUMAN_REVIEW', action: 'Present the candidate for human review.' }
});

function blocker(value) {
  return String(value || 'UNKNOWN_BLOCKER').trim().toUpperCase();
}

export function planFirstPickRemediation(diagnostic = {}) {
  const stage = String(diagnostic.stage || '').trim().toUpperCase();
  const template = PLANS[stage];
  if (!template) return { ok: false, state: 'UNCLASSIFIED_BLOCKER', blockers: ['SUPPORTED_STAGE_REQUIRED'], plan: null };

  const ready = stage === 'READY_FOR_HUMAN_REVIEW' && diagnostic.ready === true;
  return {
    ok: true,
    state: ready ? 'READY_FOR_HUMAN_REVIEW' : 'REMEDIATION_REQUIRED',
    blockers: ready ? [] : [blocker(diagnostic.blocker)],
    plan: {
      stage,
      blocker: ready ? null : blocker(diagnostic.blocker),
      priority: template.priority,
      owner: template.owner,
      action: template.action,
      externalEffectsAllowed: false,
      humanReviewRequired: true
    }
  };
}

export function prioritizeFirstPickRemediations(diagnostics = []) {
  return diagnostics.map(planFirstPickRemediation).filter((item) => item.ok).sort((a, b) => b.plan.priority - a.plan.priority);
}

export { PLANS };
export default { planFirstPickRemediation, prioritizeFirstPickRemediations, PLANS };
