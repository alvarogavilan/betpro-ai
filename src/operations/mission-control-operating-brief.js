function clean(value) {
  return String(value || '').trim();
}

function first(items = []) {
  return Array.isArray(items) && items.length ? items[0] : null;
}

export function buildMissionControlOperatingBrief(input = {}) {
  const blockerPlan = input.firstPickPlan || null;
  const campaign = first(input.marketingRanking);
  const knowledge = input.knowledgeCoverage || {};
  const blockers = [];

  if (!blockerPlan?.plan) blockers.push('FIRST_PICK_PLAN_REQUIRED');
  if (!campaign?.record) blockers.push('MARKETING_RANKING_REQUIRED');

  return {
    ok: blockers.length === 0,
    state: blockers.length ? 'OPERATING_BRIEF_INCOMPLETE' : 'OPERATING_BRIEF_READY',
    blockers,
    firstPick: blockerPlan?.plan ? {
      stage: blockerPlan.plan.stage,
      blocker: blockerPlan.plan.blocker,
      priority: blockerPlan.plan.priority,
      owner: blockerPlan.plan.owner,
      nextAction: blockerPlan.plan.action,
      humanReviewRequired: blockerPlan.plan.humanReviewRequired === true,
      externalEffectsAllowed: false
    } : null,
    growth: campaign?.record ? {
      campaignId: campaign.record.campaignId,
      channel: campaign.record.channel,
      objectiveScore: campaign.score,
      format: campaign.record.format,
      topic: campaign.record.topic,
      hook: campaign.record.hook,
      callToAction: campaign.record.callToAction
    } : null,
    knowledge: {
      competitions: Number(knowledge.competitions || 0),
      teams: Number(knowledge.teams || 0),
      players: Number(knowledge.players || 0),
      coaches: Number(knowledge.coaches || 0),
      referees: Number(knowledge.referees || 0),
      relationships: Number(knowledge.relationships || 0),
      source: clean(knowledge.source) || 'UNSPECIFIED'
    },
    safety: {
      publishingEnabled: false,
      bettingEnabled: false,
      paymentsEnabled: false,
      humanReviewRequired: true
    }
  };
}

export default { buildMissionControlOperatingBrief };
