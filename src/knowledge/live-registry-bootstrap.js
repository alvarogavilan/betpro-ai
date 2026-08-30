import { createFootballEntity, createRegistrySnapshot, mergeRegistrySnapshots } from './football-entity-registry.js';
import { persistLiveHistoryDemand } from './live-history-demand.js';

const REGISTRY_KEY = 'betpro:knowledge:football:registry';
const SOURCE_BASE = 'https://v3.football.api-sports.io';
const LICENCE = 'API_FOOTBALL_SUBSCRIPTION';

function text(value) { return String(value ?? '').trim(); }
function numberOrNull(value) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function iso(nowMs) { return new Date(Number.isFinite(nowMs) ? nowMs : Date.now()).toISOString(); }
function eventField(event = {}, ...paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((current, key) => current?.[key], event);
    if (value !== undefined && value !== null && text(value)) return value;
  }
  return null;
}
function verifiedEntity(input, checkedAt) {
  return createFootballEntity({
    ...input,
    provenance: { sourceUrl:input.sourceUrl, retrievedAt:checkedAt, licence:LICENCE },
    verification: { status:'VERIFIED', checkedAt, checkedBy:'api-football-live-radar' }
  });
}
function entitiesForEvent(event = {}, checkedAt) {
  const fixtureId = numberOrNull(eventField(event,'fixtureId','fixture.id'));
  const competitionId = numberOrNull(eventField(event,'competitionId','league.id','fixture.league.id'));
  const homeTeamId = numberOrNull(eventField(event,'homeTeamId','teams.home.id','fixture.teams.home.id'));
  const awayTeamId = numberOrNull(eventField(event,'awayTeamId','teams.away.id','fixture.teams.away.id'));
  const competition = text(eventField(event,'competition','league.name','fixture.league.name'));
  const homeTeam = text(eventField(event,'homeTeam','home','teams.home.name','fixture.teams.home.name'));
  const awayTeam = text(eventField(event,'awayTeam','away','teams.away.name','fixture.teams.away.name'));
  const country = text(eventField(event,'country','league.country','fixture.league.country','radar.sourceContext.country')) || null;
  const season = numberOrNull(eventField(event,'season','league.season','fixture.league.season','radar.sourceContext.season'));
  const entities = [];
  if (competitionId && competition) entities.push(verifiedEntity({ id:`competition:api-football:${competitionId}`, type:'COMPETITION', name:competition, attributes:{ country,season }, sourceUrl:`${SOURCE_BASE}/leagues?id=${competitionId}` },checkedAt));
  if (homeTeamId && homeTeam) entities.push(verifiedEntity({ id:`team:api-football:${homeTeamId}`, type:'TEAM', name:homeTeam, competitionId, sourceUrl:`${SOURCE_BASE}/teams?id=${homeTeamId}` },checkedAt));
  if (awayTeamId && awayTeam) entities.push(verifiedEntity({ id:`team:api-football:${awayTeamId}`, type:'TEAM', name:awayTeam, competitionId, sourceUrl:`${SOURCE_BASE}/teams?id=${awayTeamId}` },checkedAt));
  if (fixtureId && homeTeam && awayTeam) entities.push(verifiedEntity({
    id:`match:api-football:${fixtureId}`,
    type:'MATCH',
    name:`${homeTeam} vs ${awayTeam}`,
    competitionId,
    attributes:{ homeTeam,awayTeam,fixtureId,country,season },
    relations:[
      ...(homeTeamId ? [{ entityId:`team:api-football:${homeTeamId}` }] : []),
      ...(awayTeamId ? [{ entityId:`team:api-football:${awayTeamId}` }] : []),
      ...(competitionId ? [{ entityId:`competition:api-football:${competitionId}` }] : [])
    ],
    sourceUrl:`${SOURCE_BASE}/fixtures?id=${fixtureId}`
  },checkedAt));
  return entities;
}

export async function bootstrapLiveRegistrySnapshot(events = [], env = {}, options = {}) {
  const checkedAt = iso(options.nowMs);
  const diagnostics = { attempted:false,key:REGISTRY_KEY,eventsReceived:Array.isArray(events)?events.length:0,entitiesPrepared:0,previousEntityCount:0,entityCount:0,inserted:0,updated:0,retained:0,persisted:false,historyDemand:null,error:null };
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return { ...diagnostics,error:'KNOWLEDGE_REGISTRY_KV_UNAVAILABLE' };

  // LIVE is the demand signal for worldwide historical coverage. This is deliberately local-only:
  // it persists competition priority and a 2-season minimum / 3-season target, but executes zero
  // provider calls in the hot path. Unknown/deep leagues are never downgraded by tier or popularity.
  diagnostics.historyDemand = await persistLiveHistoryDemand(events,env,options);

  const incomingEntities = (Array.isArray(events)?events:[]).flatMap(event => entitiesForEvent(event,checkedAt));
  const deduplicated = [...new Map(incomingEntities.map(entity => [entity.id,entity])).values()];
  diagnostics.attempted = deduplicated.length > 0;
  diagnostics.entitiesPrepared = deduplicated.length;
  if (!deduplicated.length) return diagnostics;
  let current = createRegistrySnapshot([],checkedAt);
  try {
    const raw = await env.LIVE_KV.get(REGISTRY_KEY);
    if (raw) current = JSON.parse(raw);
  } catch (error) {
    return { ...diagnostics,error:`KNOWLEDGE_REGISTRY_READ_FAILED:${text(error?.message || error)}` };
  }
  try {
    const merged = mergeRegistrySnapshots(current,createRegistrySnapshot(deduplicated,checkedAt),checkedAt);
    await env.LIVE_KV.put(REGISTRY_KEY,JSON.stringify(merged.snapshot));
    return { ...diagnostics,...merged.metrics,persisted:true };
  } catch (error) {
    return { ...diagnostics,error:`KNOWLEDGE_REGISTRY_WRITE_FAILED:${text(error?.message || error)}` };
  }
}

export { REGISTRY_KEY, entitiesForEvent };
export default { bootstrapLiveRegistrySnapshot };
