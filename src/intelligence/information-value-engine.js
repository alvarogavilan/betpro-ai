const MODEL = 'information-value-engine-v1';

function number(value, fallback = 0) {
  if (value === null || value === undefined || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, minimum = 0, maximum = 100) {
  return Math.min(maximum, Math.max(minimum, number(value, minimum)));
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function evaluateInformationValue(input = {}) {
  const current = Math.max(0, number(input.current, 0));
  const target = Math.max(1, number(input.target, 1));
  const requestCost = Math.max(1, number(input.requestCost, 1));
  const dataValue = clamp(input.dataValue);
  const freshness = clamp(input.freshnessScore ?? 50);
  const diversity = clamp(input.diversityScore ?? 50);
  const competitionScarcity = clamp(input.competitionScarcityScore ?? 50);
  const decisionRelevance = clamp(input.decisionRelevanceScore ?? dataValue);
  const bet365Verified = input.bet365Verified === true;
  const operationalReserveProtected = input.operationalReserveProtected === true;
  const minorLeague = input.minorLeague === true;
  const gap = clamp(((target - current) / target) * 100);
  const saturation = clamp((current / target) * 100);
  const marginalNovelty = clamp(gap * 0.65 + diversity * 0.2 + competitionScarcity * 0.15);
  const grossValue = clamp(
    marginalNovelty * 0.35 +
    dataValue * 0.2 +
    decisionRelevance * 0.2 +
    freshness * 0.1 +
    competitionScarcity * 0.1 +
    (minorLeague ? 5 : 0)
  );
  const informationValueScore = Math.round(clamp(grossValue / requestCost) * 100) / 100;
  const blockers = [
    ...(!bet365Verified ? ['BET365_COVERAGE_REQUIRED'] : []),
    ...(!operationalReserveProtected ? ['OPERATIONAL_QUOTA_RESERVE_NOT_CONFIRMED'] : []),
    ...(gap <= 0 ? ['KNOWLEDGE_TARGET_SATURATED'] : []),
    ...(informationValueScore < clamp(input.minimumInformationValueScore ?? 35) ? ['INFORMATION_VALUE_TOO_LOW'] : [])
  ];

  return {
    model: MODEL,
    kind: text(input.kind) || null,
    informationValueScore,
    gap,
    saturation,
    marginalNovelty,
    components: { dataValue, freshness, diversity, competitionScarcity, decisionRelevance, requestCost },
    eligible: blockers.length === 0,
    blockers,
    reasons: [
      ...(minorLeague ? ['MINOR_LEAGUE_OPPORTUNITY'] : []),
      ...(gap >= 75 ? ['LARGE_KNOWLEDGE_GAP'] : []),
      ...(competitionScarcity >= 70 ? ['SCARCE_COMPETITION_KNOWLEDGE'] : []),
      ...(diversity >= 70 ? ['DIVERSITY_GAIN'] : []),
      ...(decisionRelevance >= 80 ? ['HIGH_DECISION_VALUE'] : [])
    ],
    safety: {
      operationalReserveProtected,
      publish: false,
      telegram: false,
      x: false,
      betting: false,
      payments: false
    }
  };
}

export const INFORMATION_VALUE_ENGINE = Object.freeze({ MODEL });
