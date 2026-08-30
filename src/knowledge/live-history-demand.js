const LIVE_HISTORY_DEMAND_KEY = 'betpro:knowledge:live-history-demand:v1';
const VERSION = 'live-history-demand-v1';
const MAX_FIXTURE_REFS = 24;

function text(value) { return String(value ?? '').trim(); }
function numberOrNull(value) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function iso(nowMs) { return new Date(Number.isFinite(nowMs) ? nowMs : Date.now()).toISOString(); }
function field(event = {}, ...paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((current, key) => current?.[key], event);
    if (value !== undefined && value !== null && text(value)) return value;
  }
  return null;
}
function seasonWindow(currentSeason) {
  const season = numberOrNull(currentSeason);
  if (!Number.isInteger(season) || season < 1870 || season > 2200) return [];
  return [season, season - 1, season - 2];
}
function normalizeLiveDemand(event = {}, observedAt) {
  const competitionId = numberOrNull(field(event, 'competitionId', 'league.id', 'fixture.league.id', 'radar.sourceContext.competitionId'));
  if (!competitionId) return null;
  const competitionName = text(field(event, 'competition', 'competitionName', 'league.name', 'fixture.league.name', 'radar.sourceContext.competitionName')) || `competition-${competitionId}`;
  const country = text(field(event, 'country', 'league.country', 'fixture.league.country', 'radar.sourceContext.country')) || null;
  const currentSeason = numberOrNull(field(event, 'season', 'league.season', 'fixture.league.season', 'radar.sourceContext.season'));
  const seasons = seasonWindow(currentSeason);
  const fixtureId = numberOrNull(field(event, 'fixtureId', 'fixture.id', 'radar.sourceContext.fixtureId'));
  return {
    id: `api-football:${competitionId}`,
    provider: 'API_FOOTBALL',
    competitionId,
    competitionName,
    country,
    currentSeason: seasons.length ? seasons[0] : null,
    seasons,
    requiredHistoricalSeasons: 2,
    targetHistoricalSeasons: 3,
    status: seasons.length ? 'QUEUED' : 'METADATA_REQUIRED',
    priority: { lane: 'LIVE', score: 1000, reason: 'ACTIVE_LIVE_COMPETITION', leagueTierAgnostic: true },
    provenance: { signal: 'api-football-live-radar', observedAt },
    fixtureRefs: fixtureId ? [fixtureId] : [],
    firstSeenAt: observedAt,
    lastSeenAt: observedAt,
    providerCallsExecuted: 0
  };
}
function mergeDemand(existing = {}, incoming = {}) {
  const existingFixtures = Array.isArray(existing.fixtureRefs) ? existing.fixtureRefs : [];
  const incomingFixtures = Array.isArray(incoming.fixtureRefs) ? incoming.fixtureRefs : [];
  const fixtures = [...new Set([...incomingFixtures, ...existingFixtures])].slice(0, MAX_FIXTURE_REFS);
  const hasIncomingSeason = Array.isArray(incoming.seasons) && incoming.seasons.length > 0;
  return {
    ...existing,
    ...incoming,
    country: incoming.country || existing.country || null,
    currentSeason: hasIncomingSeason ? incoming.currentSeason : (existing.currentSeason ?? null),
    seasons: hasIncomingSeason ? incoming.seasons : (Array.isArray(existing.seasons) ? existing.seasons : []),
    status: hasIncomingSeason ? 'QUEUED' : (existing.status === 'QUEUED' ? 'QUEUED' : 'METADATA_REQUIRED'),
    fixtureRefs: fixtures,
    firstSeenAt: existing.firstSeenAt || incoming.firstSeenAt,
    lastSeenAt: incoming.lastSeenAt || existing.lastSeenAt,
    providerCallsExecuted: 0
  };
}

export function buildLiveHistoryDemand(events = [], existingSnapshot = null, options = {}) {
  const observedAt = iso(options.nowMs);
  const current = existingSnapshot && typeof existingSnapshot === 'object' ? existingSnapshot : {};
  const prior = Array.isArray(current.demands) ? current.demands : [];
  const byId = new Map(prior.map(item => [text(item?.id), item]).filter(([id]) => id));
  let eventsAccepted = 0;
  for (const event of Array.isArray(events) ? events : []) {
    const incoming = normalizeLiveDemand(event, observedAt);
    if (!incoming) continue;
    eventsAccepted += 1;
    byId.set(incoming.id, mergeDemand(byId.get(incoming.id), incoming));
  }
  const demands = [...byId.values()].sort((a, b) => Number(b?.priority?.score || 0) - Number(a?.priority?.score || 0) || Number(a.competitionId || 0) - Number(b.competitionId || 0));
  return {
    version: VERSION,
    updatedAt: observedAt,
    policy: { liveLinked: true, leagueTierAgnostic: true, requiredHistoricalSeasons: 2, targetHistoricalSeasons: 3, hotPathProviderCalls: 0 },
    metrics: { eventsReceived: Array.isArray(events) ? events.length : 0, eventsAccepted, competitionsQueued: demands.filter(item => item.status === 'QUEUED').length, competitionsMetadataRequired: demands.filter(item => item.status === 'METADATA_REQUIRED').length },
    demands
  };
}

export async function persistLiveHistoryDemand(events = [], env = {}, options = {}) {
  const diagnostics = { attempted: false, key: LIVE_HISTORY_DEMAND_KEY, persisted: false, providerCallsExecuted: 0, competitionsQueued: 0, competitionsMetadataRequired: 0, error: null };
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return { ...diagnostics, error: 'LIVE_HISTORY_DEMAND_KV_UNAVAILABLE' };
  let current = null;
  try {
    const raw = await env.LIVE_KV.get(LIVE_HISTORY_DEMAND_KEY);
    if (raw) current = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (error) {
    return { ...diagnostics, attempted: true, error: `LIVE_HISTORY_DEMAND_READ_FAILED:${text(error?.message || error)}` };
  }
  try {
    const snapshot = buildLiveHistoryDemand(events, current, options);
    diagnostics.attempted = snapshot.metrics.eventsAccepted > 0;
    diagnostics.competitionsQueued = snapshot.metrics.competitionsQueued;
    diagnostics.competitionsMetadataRequired = snapshot.metrics.competitionsMetadataRequired;
    if (!diagnostics.attempted) return diagnostics;
    await env.LIVE_KV.put(LIVE_HISTORY_DEMAND_KEY, JSON.stringify(snapshot));
    return { ...diagnostics, persisted: true, snapshot };
  } catch (error) {
    return { ...diagnostics, attempted: true, error: `LIVE_HISTORY_DEMAND_WRITE_FAILED:${text(error?.message || error)}` };
  }
}

export { LIVE_HISTORY_DEMAND_KEY, seasonWindow, normalizeLiveDemand };
export default { buildLiveHistoryDemand, persistLiveHistoryDemand };
