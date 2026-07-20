export const LAWFUL_SOURCE_SEED = Object.freeze([
  {
    id: 'statsbomb-open-data',
    lane: 'FOOTBALL_DATA',
    title: 'StatsBomb Open Data',
    sourceUrl: 'https://github.com/statsbomb/open-data',
    licenceUrl: 'https://github.com/statsbomb/open-data/blob/master/LICENSE.pdf',
    attribution: 'StatsBomb',
    subjects: ['competitions','seasons','matches','lineups','events','three-sixty'],
    languages: ['en'],
    state: 'RIGHTS_VERIFIED',
    commercialUseReviewRequired: true,
    ingestionMode: 'OPEN_DATA_JSON',
    verifiedAt: '2026-07-20'
  },
  {
    id: 'football-data-org-api',
    lane: 'FOOTBALL_DATA',
    title: 'football-data.org API',
    sourceUrl: 'https://www.football-data.org/',
    licenceUrl: 'https://www.football-data.org/about',
    attribution: 'Data provided by football-data.org',
    subjects: ['competitions','teams','matches','standings','scorers'],
    languages: ['en'],
    state: 'RIGHTS_VERIFIED',
    commercialUseReviewRequired: true,
    ingestionMode: 'AUTHENTICATED_API',
    secretName: 'FOOTBALL_DATA_API_TOKEN',
    verifiedAt: '2026-07-20'
  },
  {
    id: 'fifa-training-centre-reference-only',
    lane: 'TRAINING_LIBRARY',
    title: 'FIFA Training Centre',
    sourceUrl: 'https://www.fifatrainingcentre.com/',
    licenceUrl: 'https://www.fifatrainingcentre.com/es/terminos-de-servicio.php',
    attribution: 'FIFA',
    subjects: ['coaching','tactics','technical-development'],
    languages: ['es','en'],
    state: 'DISCOVERED',
    ingestionMode: 'REFERENCE_ONLY',
    reason: 'CONTENT_REUSE_REQUIRES_RIGHTSHOLDER_PERMISSION',
    verifiedAt: '2026-07-20'
  }
]);

export function buildLawfulTrainingCatalog(existing = {}) {
  const current = Array.isArray(existing.items) ? existing.items : [];
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of LAWFUL_SOURCE_SEED) byId.set(item.id, { ...item });
  return {
    version: '1.0.0',
    updatedAt: new Date().toISOString(),
    items: [...byId.values()],
    sourceCount: byId.size,
    externalEffectsExecuted: false
  };
}

export default { LAWFUL_SOURCE_SEED, buildLawfulTrainingCatalog };
