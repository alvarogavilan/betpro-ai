const ALLOWED_SOURCE_TYPES = new Set([
  'book',
  'paper',
  'thesis',
  'regulation',
  'official-documentation',
  'historical-archive',
  'conference',
  'dataset',
  'technical-report',
  'periodical'
]);

const ALLOWED_STATES = new Set([
  'DETECTED',
  'CATALOGUED',
  'IN_REVIEW',
  'EXTRACTED',
  'VALIDATION_PLANNED',
  'VALIDATING',
  'VALIDATED',
  'INTEGRATED',
  'REJECTED',
  'OBSOLETE'
]);

const ADOPTABLE_STATES = new Set(['VALIDATED', 'INTEGRATED']);

function cleanText(value) {
  return String(value ?? '').trim();
}

function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(cleanText)
    .filter(Boolean))];
}

function validIsoDate(value) {
  if (!value) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

export function validateKnowledgeSource(source) {
  const errors = [];
  const item = source && typeof source === 'object' && !Array.isArray(source) ? source : {};

  if (!cleanText(item.id)) errors.push('SOURCE_ID_REQUIRED');
  if (!cleanText(item.title)) errors.push('SOURCE_TITLE_REQUIRED');
  if (!ALLOWED_SOURCE_TYPES.has(cleanText(item.type))) errors.push('SOURCE_TYPE_INVALID');
  if (!ALLOWED_STATES.has(cleanText(item.state))) errors.push('SOURCE_STATE_INVALID');
  if (!cleanText(item.language)) errors.push('SOURCE_LANGUAGE_REQUIRED');
  if (!cleanText(item.licenseStatus)) errors.push('LICENSE_STATUS_REQUIRED');
  if (!validIsoDate(item.discoveredAt)) errors.push('DISCOVERED_AT_INVALID');
  if (!uniqueStrings(item.domains).length) errors.push('SOURCE_DOMAIN_REQUIRED');
  if (!uniqueStrings(item.references).length) errors.push('SOURCE_REFERENCE_REQUIRED');

  if (ADOPTABLE_STATES.has(cleanText(item.state))) {
    if (!cleanText(item.originalSummary)) errors.push('ORIGINAL_SUMMARY_REQUIRED');
    if (!uniqueStrings(item.hypotheses).length) errors.push('HYPOTHESIS_REQUIRED');
    if (!uniqueStrings(item.validationEvidence).length) errors.push('VALIDATION_EVIDENCE_REQUIRED');
    if (!uniqueStrings(item.targetDepartments).length) errors.push('TARGET_DEPARTMENT_REQUIRED');
    if (cleanText(item.licenseStatus).toUpperCase() === 'UNKNOWN') errors.push('LICENSE_MUST_BE_RESOLVED');
  }

  if (cleanText(item.state) === 'INTEGRATED' && !uniqueStrings(item.integrationRefs).length) {
    errors.push('INTEGRATION_REFERENCE_REQUIRED');
  }

  return {
    ok: errors.length === 0,
    errors
  };
}

export function normalizeKnowledgeSource(source) {
  const item = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  return {
    id: cleanText(item.id),
    title: cleanText(item.title),
    authors: uniqueStrings(item.authors),
    year: Number.isFinite(Number(item.year)) ? Number(item.year) : null,
    type: cleanText(item.type),
    language: cleanText(item.language),
    licenseStatus: cleanText(item.licenseStatus),
    state: cleanText(item.state),
    discoveredAt: cleanText(item.discoveredAt),
    reviewedAt: cleanText(item.reviewedAt) || null,
    reviewDueAt: cleanText(item.reviewDueAt) || null,
    domains: uniqueStrings(item.domains),
    references: uniqueStrings(item.references),
    originalSummary: cleanText(item.originalSummary),
    hypotheses: uniqueStrings(item.hypotheses),
    requiredData: uniqueStrings(item.requiredData),
    validationPlan: uniqueStrings(item.validationPlan),
    validationEvidence: uniqueStrings(item.validationEvidence),
    targetDepartments: uniqueStrings(item.targetDepartments),
    integrationRefs: uniqueStrings(item.integrationRefs),
    rejectionReasons: uniqueStrings(item.rejectionReasons),
    notes: cleanText(item.notes)
  };
}

export function registerKnowledgeSource(registry, source) {
  const current = Array.isArray(registry) ? registry.map(normalizeKnowledgeSource) : [];
  const normalized = normalizeKnowledgeSource(source);
  const validation = validateKnowledgeSource(normalized);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, registry: current };
  }
  if (current.some((item) => item.id === normalized.id)) {
    return { ok: false, errors: ['SOURCE_ID_DUPLICATE'], registry: current };
  }
  return {
    ok: true,
    source: normalized,
    registry: [...current, normalized]
  };
}

export function knowledgeDistributionPlan(source) {
  const normalized = normalizeKnowledgeSource(source);
  const validation = validateKnowledgeSource(normalized);
  if (!validation.ok) {
    return { distributable: false, blockers: validation.errors, deliveries: [] };
  }
  if (!ADOPTABLE_STATES.has(normalized.state)) {
    return { distributable: false, blockers: ['SOURCE_NOT_VALIDATED'], deliveries: [] };
  }
  return {
    distributable: true,
    blockers: [],
    deliveries: normalized.targetDepartments.map((department) => ({
      department,
      sourceId: normalized.id,
      hypotheses: normalized.hypotheses,
      validationEvidence: normalized.validationEvidence,
      integrationRefs: normalized.integrationRefs
    }))
  };
}

export function buildKnowledgeWatchDigest(registry, now = new Date()) {
  const items = Array.isArray(registry) ? registry.map(normalizeKnowledgeSource) : [];
  const timestamp = now instanceof Date ? now : new Date(now);
  const due = items.filter((item) => item.reviewDueAt && Date.parse(item.reviewDueAt) <= timestamp.getTime());
  const pending = items.filter((item) => ['DETECTED', 'CATALOGUED', 'IN_REVIEW', 'EXTRACTED', 'VALIDATION_PLANNED', 'VALIDATING'].includes(item.state));
  return {
    generatedAt: timestamp.toISOString(),
    totalSources: items.length,
    pendingReview: pending.map((item) => item.id),
    overdueReview: due.map((item) => item.id),
    validated: items.filter((item) => item.state === 'VALIDATED').map((item) => item.id),
    integrated: items.filter((item) => item.state === 'INTEGRATED').map((item) => item.id),
    rejected: items.filter((item) => item.state === 'REJECTED').map((item) => item.id)
  };
}

export const KNOWLEDGE_SOURCE_TYPES = Object.freeze([...ALLOWED_SOURCE_TYPES]);
export const KNOWLEDGE_STATES = Object.freeze([...ALLOWED_STATES]);
