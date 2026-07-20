const PRIORITY_TYPES = Object.freeze(['COMPETITION','TEAM','PLAYER','MATCH','SEASON','COACH','REFEREE','STADIUM']);

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }

export function buildStatisticsIngestionPlan({ sources = [], coverage = {}, now = new Date().toISOString() } = {}) {
  const approved = list(sources).filter((source) => source.lane === 'FOOTBALL_DATA' && source.state === 'RIGHTS_VERIFIED');
  const missing = new Set(list(coverage.missingVerifiedTypes));
  const jobs = [];

  for (const type of PRIORITY_TYPES) {
    if (!missing.has(type)) continue;
    const candidates = approved.filter((source) => list(source.subjects).some((subject) => {
      const value = text(subject).toUpperCase();
      return value === `${type}S` || value === type || (type === 'MATCH' && value === 'MATCHES');
    }));
    jobs.push({
      id: `populate-${type.toLowerCase()}`,
      priority: ['COMPETITION','TEAM','PLAYER','MATCH'].includes(type) ? 'P0' : 'P1',
      entityType: type,
      providers: candidates.map((source) => source.id),
      ready: candidates.length > 0,
      blocker: candidates.length > 0 ? null : 'NO_RIGHTS_VERIFIED_PROVIDER'
    });
  }

  return {
    model: 'betpro-statistics-ingestion-plan-v1',
    generatedAt: now,
    approvedProviderCount: approved.length,
    jobs,
    runnableJobs: jobs.filter((job) => job.ready).length,
    blockedJobs: jobs.filter((job) => !job.ready).length,
    automatedBettingEnabled: false,
    externalEffectsExecuted: false
  };
}

export default { buildStatisticsIngestionPlan };
