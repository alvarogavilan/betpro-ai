const DEFAULT_HISTORY_BUDGET = 0;

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function utcDay() { return new Date().toISOString().slice(0, 10); }

async function readCount(store, key) {
  if (!store) return 0;
  const raw = await store.get(key);
  return Math.max(0, Math.floor(number(raw, 0)));
}

async function writeCount(store, key, value) {
  if (!store) return;
  await store.put(key, String(Math.max(0, Math.floor(value))), { expirationTtl: 172800 });
}

export function historicalQuotaPolicy(env = {}) {
  const dailyLimit = Math.max(0, Math.floor(number(env.BETPRO_API_FOOTBALL_DAILY_LIMIT, 0)));
  const reservedForOperations = Math.max(0, Math.floor(number(env.BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS, dailyLimit)));
  const historyDailyBudget = Math.max(0, Math.floor(number(env.BETPRO_HISTORY_DAILY_REQUEST_BUDGET, DEFAULT_HISTORY_BUDGET)));
  return {
    dailyLimit,
    reservedForOperations: Math.min(dailyLimit, reservedForOperations),
    historyDailyBudget,
    enabled: dailyLimit > 0 && historyDailyBudget > 0 && reservedForOperations < dailyLimit
  };
}

export async function historicalQuotaStatus(env = {}) {
  const store = env.LIVE_KV || env.BETPRO_MEMORY;
  const day = utcDay();
  const policy = historicalQuotaPolicy(env);
  const totalUsed = await readCount(store, `quota:${day}`);
  const historyUsed = await readCount(store, `quota:history:${day}`);
  const totalHeadroomBeforeReserve = Math.max(0, policy.dailyLimit - policy.reservedForOperations - totalUsed);
  const historyHeadroom = Math.max(0, policy.historyDailyBudget - historyUsed);
  const availableForHistory = policy.enabled ? Math.min(totalHeadroomBeforeReserve, historyHeadroom) : 0;
  return {
    day,
    policy,
    usage: { totalUsed, historyUsed },
    availableForHistory,
    blocked: availableForHistory <= 0,
    reason: !policy.enabled ? 'HISTORICAL_QUOTA_NOT_EXPLICITLY_ENABLED'
      : totalHeadroomBeforeReserve <= 0 ? 'OPERATIONAL_QUOTA_RESERVE_PROTECTED'
      : historyHeadroom <= 0 ? 'HISTORICAL_DAILY_BUDGET_EXHAUSTED'
      : null
  };
}

export async function claimHistoricalApiRequest(env = {}) {
  const store = env.LIVE_KV || env.BETPRO_MEMORY;
  if (!store) throw new Error('football_library_kv_missing');
  const status = await historicalQuotaStatus(env);
  if (status.blocked) throw new Error(status.reason || 'HISTORICAL_QUOTA_BLOCKED');
  await writeCount(store, `quota:${status.day}`, status.usage.totalUsed + 1);
  await writeCount(store, `quota:history:${status.day}`, status.usage.historyUsed + 1);
  return { ...status, claimed: 1, remainingAfterClaim: status.availableForHistory - 1 };
}

export const HISTORICAL_QUOTA_DEFAULTS = Object.freeze({
  historyDailyBudget: DEFAULT_HISTORY_BUDGET,
  enabledByDefault: false
});
