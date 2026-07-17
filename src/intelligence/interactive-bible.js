function text(value) {
  return String(value ?? '').trim();
}

function words(value) {
  return text(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
}

function unique(values) {
  return [...new Set(values)];
}

function normalizeSection(section = {}, index = 0) {
  const id = text(section.id) || `section-${index + 1}`;
  const title = text(section.title);
  const body = text(section.body || section.content || section.summary);
  const tags = unique((Array.isArray(section.tags) ? section.tags : []).map(text).filter(Boolean));
  const references = unique((Array.isArray(section.references) ? section.references : []).map(text).filter(Boolean));
  const updatedAt = text(section.updatedAt || section.updated_at) || null;
  const source = text(section.source) || 'BETPRO_BIBLE';

  return { id, title, body, tags, references, updatedAt, source };
}

function scoreSection(section, queryTokens) {
  const titleTokens = words(section.title);
  const bodyTokens = words(section.body);
  const tagTokens = words(section.tags.join(' '));
  let score = 0;
  const matched = [];

  for (const token of queryTokens) {
    let tokenScore = 0;
    if (titleTokens.includes(token)) tokenScore += 6;
    if (tagTokens.includes(token)) tokenScore += 4;
    if (bodyTokens.includes(token)) tokenScore += 2;
    if (tokenScore > 0) {
      score += tokenScore;
      matched.push(token);
    }
  }

  return { score, matched: unique(matched) };
}

function excerpt(body, matched, maxLength = 360) {
  const clean = text(body);
  if (clean.length <= maxLength) return clean;
  const lower = clean.toLowerCase();
  const firstMatch = matched
    .map((token) => lower.indexOf(token))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, firstMatch - Math.floor(maxLength / 3));
  const end = Math.min(clean.length, start + maxLength);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

export function buildBibleIndex(sections = []) {
  const normalized = (Array.isArray(sections) ? sections : []).map(normalizeSection);
  return {
    version: 'BETPRO_INTERACTIVE_BIBLE_V1',
    generatedAt: new Date().toISOString(),
    sections: normalized,
    sectionCount: normalized.length
  };
}

export function queryBible(index = {}, query = '', options = {}) {
  const queryTokens = unique(words(query));
  const limit = Math.max(1, Math.min(Number(options.limit || 5), 20));
  const sections = Array.isArray(index.sections) ? index.sections : [];

  if (queryTokens.length === 0) {
    return {
      ok: false,
      state: 'BIBLE_QUERY_REJECTED',
      blockers: ['QUERY_REQUIRED'],
      answer: null,
      citations: []
    };
  }

  const ranked = sections
    .map((section) => ({ section, ...scoreSection(section, queryTokens) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.section.title.localeCompare(right.section.title))
    .slice(0, limit);

  if (ranked.length === 0) {
    return {
      ok: true,
      state: 'BIBLE_NO_MATCH',
      answer: 'No hay una respuesta respaldada por la Biblia para esta consulta.',
      citations: [],
      matchedSections: []
    };
  }

  const citations = ranked.map(({ section, score, matched }) => ({
    id: section.id,
    title: section.title,
    score,
    matched,
    excerpt: excerpt(section.body, matched),
    references: section.references,
    source: section.source,
    updatedAt: section.updatedAt
  }));

  return {
    ok: true,
    state: 'BIBLE_ANSWER_READY',
    answer: citations.map((citation) => `${citation.title}: ${citation.excerpt}`).join('\n\n'),
    citations,
    matchedSections: citations.map(({ id, title, score }) => ({ id, title, score }))
  };
}

export function validateBibleMutation(input = {}) {
  const blockers = [];
  const section = normalizeSection(input.section || input);
  const approvedBy = text(input.approvedBy);
  const changeReference = text(input.changeReference || input.pullRequest || input.commitSha);

  if (!section.title) blockers.push('BIBLE_TITLE_REQUIRED');
  if (!section.body) blockers.push('BIBLE_BODY_REQUIRED');
  if (!approvedBy) blockers.push('BIBLE_APPROVER_REQUIRED');
  if (!changeReference) blockers.push('BIBLE_CHANGE_REFERENCE_REQUIRED');
  if (input.externalEffectsExecuted === true) blockers.push('EXTERNAL_EFFECT_ALREADY_EXECUTED');

  return {
    ok: blockers.length === 0,
    blockers,
    section,
    approvedBy,
    changeReference
  };
}

export default { buildBibleIndex, queryBible, validateBibleMutation };
