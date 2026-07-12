export function runRuleEngine(input = {}, context = {}, registry) {
  const rules = registry?.list ? registry.list() : [];
  const results = [];
  let scoreDelta = 0;
  const reasons = [];
  const tags = [];
  const riskFlags = [];
  const errors = [];

  for (const rule of rules) {
    if (rule.enabled === false) {
      results.push({ id: rule.id, name: rule.name, priority: rule.priority, enabled: false, skipped: true, passed: true, scoreDelta: 0, reasons: [], tags: [], riskFlags: [], metadata: {} });
      continue;
    }
    try {
      const out = rule.evaluate(input, context) || {};
      const normalized = {
        id: rule.id,
        name: rule.name,
        priority: rule.priority,
        enabled: true,
        passed: out.passed !== false,
        scoreDelta: Number(out.scoreDelta || 0),
        reasons: Array.isArray(out.reasons) ? out.reasons : [],
        tags: Array.isArray(out.tags) ? out.tags : [],
        riskFlags: Array.isArray(out.riskFlags) ? out.riskFlags : [],
        metadata: out.metadata && typeof out.metadata === 'object' ? out.metadata : {},
      };
      results.push(normalized);
      scoreDelta += normalized.scoreDelta;
      reasons.push(...normalized.reasons);
      tags.push(...normalized.tags);
      riskFlags.push(...normalized.riskFlags);
    } catch (error) {
      const controlled = { id: rule.id, name: rule.name, priority: rule.priority, enabled: true, passed: false, scoreDelta: 0, reasons: [`Regla ${rule.id} falló de forma controlada.`], tags: ['rule_error'], riskFlags: ['rule_error'], metadata: { error: String(error?.message || error) } };
      results.push(controlled);
      reasons.push(...controlled.reasons);
      tags.push(...controlled.tags);
      riskFlags.push(...controlled.riskFlags);
      errors.push(controlled);
    }
  }

  return {
    passed: results.every(r => r.passed),
    scoreDelta,
    reasons,
    tags: [...new Set(tags)],
    riskFlags: [...new Set(riskFlags)],
    results,
    errors,
    safety: { realBettingEnabled: false, autoPublishEnabled: false, automaticPaymentsEnabled: false, humanApprovalRequired: true, telegramRealSendEnabled: false },
  };
}
