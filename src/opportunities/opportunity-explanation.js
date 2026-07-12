function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function buildOpportunityExplanation(result, missingData) {
  const positiveFactors = [];
  const negativeFactors = [];
  const safetyFactors = ['HUMAN_APPROVAL_REQUIRED', 'REAL_BETTING_DISABLED', 'AUTO_PUBLISH_DISABLED', 'TELEGRAM_AUTO_SEND_DISABLED', 'AUTOMATIC_PAYMENTS_DISABLED'];

  if (result.radarState === 'OPPORTUNITY') positiveFactors.push('RADAR_OPPORTUNITY');
  if (result.overallScore > 0) positiveFactors.push('HAS_OVERALL_SCORE');
  if (result.confidence > 0) positiveFactors.push('HAS_CONFIDENCE');
  if (result.expectedEdge > 0) positiveFactors.push('POSITIVE_EXPECTED_EDGE');
  if (result.expectedValue > 0) positiveFactors.push('POSITIVE_EXPECTED_VALUE');
  if (result.expectedValue <= 0) negativeFactors.push('NON_POSITIVE_EXPECTED_VALUE');
  if (result.dataQuality < 40) negativeFactors.push('INSUFFICIENT_DATA_QUALITY');
  if (result.risk >= 70) negativeFactors.push('HIGH_RISK');
  if (result.blocked) negativeFactors.push('BLOCKED_BY_SAFETY_OR_RULES');
  for (const field of missingData) negativeFactors.push(`MISSING_${field.toUpperCase()}`);

  return {
    summary: result.blocked ? 'REJECTED_REVIEW_REQUIRED' : 'RANKED_REVIEW_REQUIRED',
    positiveFactors: unique(positiveFactors),
    negativeFactors: unique(negativeFactors),
    safetyFactors,
    missingData: unique(missingData),
    reasonCodes: unique(result.reasonCodes)
  };
}

module.exports = { buildOpportunityExplanation };
