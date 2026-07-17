const ENTITY_TYPES = new Set([
  'COMPETITION',
  'SEASON',
  'CLUB',
  'TEAM',
  'PLAYER',
  'COACH',
  'REFEREE',
  'STADIUM',
  'MATCH',
  'TACTICAL_CONCEPT'
]);

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function uniqueStrings(values = []) {
  if (!Array.isArray(values)) throw new TypeError('aliases must be an array');
  return [...new Set(values.map((value) => requireText(value, 'alias')))];
}

export function createFootballEntity(input = {}) {
  const id = requireText(input.id, 'id');
  const type = requireText(input.type, 'type');
  const name = requireText(input.name, 'name');

  if (!ENTITY_TYPES.has(type)) {
    throw new RangeError(`unsupported football entity type: ${type}`);
  }

  const provenance = input.provenance ?? {};
  const sourceUrl = requireText(provenance.sourceUrl, 'provenance.sourceUrl');
  const retrievedAt = requireText(provenance.retrievedAt, 'provenance.retrievedAt');
  const licence = requireText(provenance.licence, 'provenance.licence');

  return Object.freeze({
    schemaVersion: '1.0.0',
    id,
    type,
    name,
    aliases: uniqueStrings(input.aliases),
    country: input.country ?? null,
    competitionId: input.competitionId ?? null,
    clubId: input.clubId ?? null,
    teamId: input.teamId ?? null,
    attributes: Object.freeze({ ...(input.attributes ?? {}) }),
    relations: Array.isArray(input.relations) ? input.relations.map((relation) => ({ ...relation })) : [],
    validity: Object.freeze({
      validFrom: input.validFrom ?? null,
      validTo: input.validTo ?? null,
      current: input.current !== false
    }),
    provenance: Object.freeze({ sourceUrl, retrievedAt, licence }),
    verification: Object.freeze({
      status: input.verification?.status ?? 'UNVERIFIED',
      checkedAt: input.verification?.checkedAt ?? null,
      checkedBy: input.verification?.checkedBy ?? null
    })
  });
}

export function createRegistrySnapshot(entities = [], generatedAt = new Date().toISOString()) {
  if (!Array.isArray(entities)) throw new TypeError('entities must be an array');

  const byId = new Map();
  for (const entity of entities) {
    if (!entity?.id) throw new TypeError('every entity must have an id');
    if (byId.has(entity.id)) throw new Error(`duplicate football entity id: ${entity.id}`);
    byId.set(entity.id, entity);
  }

  return Object.freeze({
    schemaVersion: '1.0.0',
    generatedAt,
    entityCount: entities.length,
    entities: [...entities]
  });
}

function timestamp(value) {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function preferredEntity(existing, incoming) {
  const existingVerified = canUseForPickEvidence(existing);
  const incomingVerified = canUseForPickEvidence(incoming);
  if (existingVerified !== incomingVerified) return incomingVerified ? incoming : existing;
  return timestamp(incoming?.provenance?.retrievedAt) >= timestamp(existing?.provenance?.retrievedAt)
    ? incoming
    : existing;
}

export function mergeRegistrySnapshots(current = {}, incoming = {}, generatedAt = new Date().toISOString()) {
  const existingEntities = Array.isArray(current?.entities) ? current.entities : [];
  const incomingEntities = Array.isArray(incoming?.entities) ? incoming.entities : [];
  const byId = new Map(existingEntities.map((entity) => [entity.id, entity]));
  let inserted = 0;
  let updated = 0;
  let retained = 0;

  for (const entity of incomingEntities) {
    if (!entity?.id) throw new TypeError('every incoming entity must have an id');
    const existing = byId.get(entity.id);
    if (!existing) {
      byId.set(entity.id, entity);
      inserted += 1;
      continue;
    }
    const preferred = preferredEntity(existing, entity);
    byId.set(entity.id, preferred);
    if (preferred === entity) updated += 1;
    else retained += 1;
  }

  const snapshot = createRegistrySnapshot([...byId.values()], generatedAt);
  return Object.freeze({
    snapshot,
    metrics: Object.freeze({
      previousEntityCount: existingEntities.length,
      incomingEntityCount: incomingEntities.length,
      entityCount: snapshot.entityCount,
      inserted,
      updated,
      retained,
      cumulative: true,
      destructiveDeletes: 0
    })
  });
}

export function canUseForPickEvidence(entity) {
  return Boolean(
    entity &&
    entity.verification?.status === 'VERIFIED' &&
    entity.provenance?.sourceUrl &&
    entity.provenance?.retrievedAt &&
    entity.provenance?.licence
  );
}

export { ENTITY_TYPES };