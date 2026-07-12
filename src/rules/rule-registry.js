export function createRuleRegistry(rules = []) {
  const byId = new Map();
  for (const rule of rules) {
    if (!rule || !rule.id) continue;
    byId.set(rule.id, Object.freeze({ enabled: true, priority: 100, ...rule }));
  }
  return Object.freeze({
    list() { return [...byId.values()].sort((a, b) => (a.priority - b.priority) || String(a.id).localeCompare(String(b.id))); },
    get(id) { return byId.get(id) || null; },
  });
}
