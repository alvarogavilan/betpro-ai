import { memoryStore } from '../services/memory-service.js';
import { loadTargetedLiveHistoricalProfiles } from './targeted-live-history.js';

const MODEL = 'football-library-v1';
const MIN_BASELINE_SEASONS = 2;
const MAX_PROFILE_FIXTURES = 2500;
const ENTITY_TYPES = new Set([
  'competition', 'season', 'team', 'fixture', 'player', 'coach', 'referee',
  'lineup', 'injury', 'suspension', 'standing', 'statistic', 'odds',
  'prediction', 'review', 'observation'
]);

function text(value) { return String(value ?? '').trim(); }
function slug(value) {
  return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function nowIso() { return new Date().toISOString(); }

function providerIdentity(provider, externalId) {
  const p = slug(provider);
  const id = text(externalId);
  if (!p || !id) throw new Error('provider_and_external_id_required');
  return `${p}:${id}`;
}

export function canonicalEntity(input = {}) {
  const type = slug(input.type);
  if (!ENTITY_TYPES.has(type)) throw new Error('unsupported_entity_type');
  const provider = text(input.provider);
  const externalId = text(input.externalId ?? input.id);
  const providerKey = providerIdentity(provider, externalId);
  const season = text(input.season);
  const competitionId = text(input.competitionId);
  const canonicalId = text(input.canonicalId) || `${type}:${providerKey}`;

  return {
    model: MODEL,
    type,
    canonicalId,
    provider,
    externalId,
    providerKey,
    competitionId: competitionId || null,
    season: season || null,
    name: text(input.name) || null,
    data: object(input.data),
    source: {
      provider,
      fetchedAt: text(input.fetchedAt) || nowIso(),
      observedAt: text(input.observedAt) || text(input.fetchedAt) || nowIso(),
      quality: Number.isFinite(Number(input.quality)) ? Number(input.quality) : null,
      freshnessSeconds: Number.isFinite(Number(input.freshnessSeconds)) ? Number(input.freshnessSeconds) : null
    },
    aliases: list(input.aliases).map(text).filter(Boolean),
    updatedAt: nowIso()
  };
}

export function entityKey(entity) {
  return `library:v1:entity:${entity.type}:${encodeURIComponent(entity.canonicalId)}`;
}

function indexKey(type, value) {
  return `library:v1:index:${type}:${encodeURIComponent(text(value))}`;
}
export { indexKey };

async function readJson(store, key, fallback = null) {
  const raw = await store.get(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

async function writeJson(store, key, value) {
  await store.put(key, JSON.stringify(value));
}

async function appendUnique(store, key, value, limit = 5000) {
  const current = await readJson(store, key, []);
  const next = [value, ...current.filter(item => item !== value)].slice(0, limit);
  await writeJson(store, key, next);
  return next;
}

export async function upsertLibraryEntity(env, input = {}) {
  const store = memoryStore(env);
  if (!store) throw new Error('football_library_kv_missing');
  const incoming = canonicalEntity(input);
  const key = entityKey(incoming);
  const existing = await readJson(store, key, null);
  const merged = existing ? {
    ...existing,
    ...incoming,
    data: { ...object(existing.data), ...object(incoming.data) },
    aliases: [...new Set([...list(existing.aliases), ...list(incoming.aliases)])],
    createdAt: existing.createdAt || existing.updatedAt || incoming.updatedAt,
    updatedAt: incoming.updatedAt
  } : { ...incoming, createdAt: incoming.updatedAt };

  await writeJson(store, key, merged);
  await appendUnique(store, indexKey('type', merged.type), merged.canonicalId);
  await appendUnique(store, indexKey('provider', merged.providerKey), merged.canonicalId);
  if (merged.competitionId) await appendUnique(store, indexKey('competition', merged.competitionId), merged.canonicalId);
  if (merged.season) await appendUnique(store, indexKey('season', `${merged.competitionId || 'global'}:${merged.season}`), merged.canonicalId);
  if (merged.type === 'fixture') {
    for (const teamId of list(merged.data.teamIds)) await appendUnique(store, indexKey('team-fixtures', teamId), merged.canonicalId, 10000);
    for (const playerId of list(merged.data.playerIds)) await appendUnique(store, indexKey('player-fixtures', playerId), merged.canonicalId, 10000);
    if (merged.data.refereeId) await appendUnique(store, indexKey('referee-fixtures', merged.data.refereeId), merged.canonicalId, 10000);
  }
  await updateCoverage(store, merged, !existing);
  return merged;
}

async function updateCoverage(store, entity, isNew) {
  const key = 'library:v1:coverage';
  const coverage = await readJson(store, key, {
    model: MODEL,
    available: true,
    entities: {},
    seasons: [],
    competitions: [],
    firstObservedAt: null,
    lastUpdatedAt: null
  });
  if (isNew) coverage.entities[entity.type] = Number(coverage.entities[entity.type] || 0) + 1;
  if (entity.season) coverage.seasons = [...new Set([...coverage.seasons, entity.season])].sort();
  if (entity.competitionId) coverage.competitions = [...new Set([...coverage.competitions, entity.competitionId])].sort();
  coverage.firstObservedAt = coverage.firstObservedAt || entity.source.observedAt;
  coverage.lastUpdatedAt = entity.updatedAt;
  coverage.baseline = {
    minimumSeasons: MIN_BASELINE_SEASONS,
    observedSeasons: coverage.seasons.length,
    ready: coverage.seasons.length >= MIN_BASELINE_SEASONS
  };
  await writeJson(store, key, coverage);
}

export async function getLibraryEntity(env, type, canonicalId) {
  const store = memoryStore(env);
  if (!store) return null;
  return readJson(store, entityKey({ type: slug(type), canonicalId: text(canonicalId) }), null);
}

export async function getLibraryIndex(env, type, value) {
  const store = memoryStore(env);
  if (!store) return [];
  return readJson(store, indexKey(type, value), []);
}

async function getMany(env, ids = []) {
  const output = [];
  // Large historical profiles are read in bounded parallel batches so the 2,500-match LIVE
  // ceiling does not turn into thousands of serial KV round trips.
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = await Promise.all(ids.slice(offset, offset + 50).map(async id => {
      const type = text(id).split(':')[0];
      return getLibraryEntity(env, type, id);
    }));
    output.push(...batch.filter(Boolean));
  }
  return output;
}

export async function getMatchHistoricalProfile(env, input = {}) {
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, blockers: ['FOOTBALL_LIBRARY_KV_MISSING'] };
  const homeTeamId = text(input.homeTeamId);
  const awayTeamId = text(input.awayTeamId);
  const requested = Number(input.limit || 20);
  const limit = Math.max(1, Math.min(MAX_PROFILE_FIXTURES, Number.isFinite(requested) ? requested : 20));
  const homeIds = homeTeamId ? (await readJson(store, indexKey('team-fixtures', homeTeamId), [])).slice(0, limit) : [];
  const awayIds = awayTeamId ? (await readJson(store, indexKey('team-fixtures', awayTeamId), [])).slice(0, limit) : [];
  const awayIdSet = new Set(awayIds);
  const shared = homeIds.filter(id => awayIdSet.has(id));
  const coverage = await readJson(store, 'library:v1:coverage', null);
  const legacy={
    model:MODEL,available:true,homeTeamId:homeTeamId||null,awayTeamId:awayTeamId||null,
    homeFixtures:await getMany(env,homeIds),awayFixtures:await getMany(env,awayIds),headToHead:await getMany(env,shared),coverage,
    blockers:coverage?.baseline?.ready?[]:['HISTORICAL_BASELINE_INCOMPLETE']
  };
  const enabled=text(env.BETPRO_TARGETED_LIVE_HISTORY_ENABLED).toLowerCase()==='true';
  if(!enabled||!homeTeamId||!awayTeamId||(legacy.homeFixtures.length>0&&legacy.awayFixtures.length>0))return legacy;
  const targeted=await loadTargetedLiveHistoricalProfiles(env,{homeTeamId,awayTeamId},{fetchImpl:input.fetchImpl||fetch,nowMs:Number.isFinite(Number(input.nowMs))?Number(input.nowMs):Date.now()});
  if(targeted?.ready!==true)return{...legacy,blockers:[...new Set([...legacy.blockers,...list(targeted?.blockers)])],targetedFallback:{attempted:true,ready:false,requests:Number(targeted?.requests||0),error:text(targeted?.error)||null}};
  const homeFixtures=list(targeted?.home?.fixtures).slice(0,limit),awayFixtures=list(targeted?.away?.fixtures).slice(0,limit);
  const awayCanonicalIds=new Set(awayFixtures.map(item=>item?.canonicalId).filter(Boolean));
  const headToHead=homeFixtures.filter(item=>awayCanonicalIds.has(item?.canonicalId));
  return{model:MODEL,available:true,homeTeamId,awayTeamId,homeFixtures,awayFixtures,headToHead,coverage:{model:MODEL,available:true,baseline:{minimumSeasons:MIN_BASELINE_SEASONS,observedSeasons:[...new Set([...list(targeted?.home?.seasons),...list(targeted?.away?.seasons)])].length,ready:true},targetedSource:'api-football-targeted-history-v1'},blockers:[],targetedFallback:{attempted:true,ready:true,requests:Number(targeted.requests||0),cacheHits:[targeted?.home?.cacheHit===true,targeted?.away?.cacheHit===true].filter(Boolean).length}};
}

export async function getLibraryCoverage(env) {
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, baseline: { minimumSeasons: MIN_BASELINE_SEASONS, observedSeasons: 0, ready: false } };
  return readJson(store, 'library:v1:coverage', {
    model: MODEL,
    available: true,
    entities: {},
    seasons: [],
    competitions: [],
    baseline: { minimumSeasons: MIN_BASELINE_SEASONS, observedSeasons: 0, ready: false }
  });
}

export const FOOTBALL_LIBRARY = Object.freeze({ MODEL, MIN_BASELINE_SEASONS, MAX_PROFILE_FIXTURES, ENTITY_TYPES: [...ENTITY_TYPES] });