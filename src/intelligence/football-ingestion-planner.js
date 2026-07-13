import { historicalKnowledgeScore } from './football-knowledge-score.js';

const MODEL = 'football-ingestion-planner-v1';

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, number(value, min)));
}

function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function hasVerifiedBet365Coverage(competition = {}) { return competition.bet365?.verified === true; }

const DATA_VALUE = Object.freeze({
  fixtures: 70,
  players: 85,
  referees: 68,
  lineups: 92,
  statistics: 95,
  injuries: 94,
  odds: 96,
  standings: 55,
  coaches: 65
});

const REQUEST_COST = Object.freeze({
  fixtures: 1,
  players: 1,
  referees: 1,
  lineups: 1,
  statistics: 1,
  injuries: 1,
  odds: 1,
  standings: 1,
  coaches: 1
});

function priorityTier(competition = {}) {
  return competition.tier === 'minor' ? 1 : 2;
}

function metricValue(coverage = {}, kind) {
  const aliases = {
    fixtures: ['fixturesStored', 'fixtures'],
    players: ['playersDocumented', 'players'],
    referees: ['refereesDocumented', 'referees'],
    lineups: ['lineupsStored', 'lineups'],
    statistics: ['statisticsStored', 'statistics'],
    injuries: ['injuriesStored', 'injuries'],
    odds: ['oddsSnapshots', 'odds'],
    standings: ['standingsStored', 'standings'],
    coaches: ['coachesDocumented', 'coaches']
  };
  for (const key of aliases[kind] || [kind]) {
    if (coverage[key] !== undefined) return number(coverage[key], 0);
  }
  return 0;
}

function targetValue(targets = {}, kind) {
  const defaults = {
    fixtures: 500,
    players: 400,
    referees: 40,
    lineups: 300,
    statistics: 300,
    injuries: 100,
    odds: 500,
    standings: 40,
    coaches: 40
  };
  return Math.max(1, number(targets[kind], defaults[kind] || 100));
}

function capabilityKey(kind) {
  if (kind === 'statistics') return 'fixtureStatistics';
  if (kind === 'coaches' || kind === 'referees') return 'fixtures';
  return kind;
}

export function planCompetitionIngestion(competition = {}, coverage = {}, options = {}) {
  const availableRequests = Math.max(0, Math.floor(number(options.availableHistoricalRequests, 0)));
  const maxTasks = Math.max(0, Math.floor(number(options.maxTasks, availableRequests)));
  const targets = options.targets || {};
  const historical = historicalKnowledgeScore({
    seasonsObserved: coverage.seasonsObserved ?? list(coverage.seasons).length,
    targetSeasons: options.targetSeasons ?? 5,
    fixturesStored: metricValue(coverage, 'fixtures'),
    playersDocumented: metricValue(coverage, 'players'),
    refereesDocumented: metricValue(coverage, 'referees'),
    lineupsStored: metricValue(coverage, 'lineups'),
    statisticsStored: metricValue(coverage, 'statistics'),
    injuriesStored: metricValue(coverage, 'injuries'),
    oddsSnapshots: metricValue(coverage, 'odds'),
    freshnessScore: coverage.freshnessScore ?? 0
  });

  const bet365Verified = hasVerifiedBet365Coverage(competition);
  const quotaAvailable = availableRequests > 0;
  const blocker = !bet365Verified
    ? 'BET365_COVERAGE_REQUIRED'
    : (!quotaAvailable ? 'HISTORICAL_QUOTA_UNAVAILABLE' : null);

  const tasks = [];
  if (bet365Verified && quotaAvailable) {
    for (const kind of Object.keys(DATA_VALUE)) {
      const capability = capabilityKey(kind);
      if (competition.capabilities && competition.capabilities[capability] === false) continue;
      const current = metricValue(coverage, kind);
      const target = targetValue(targets, kind);
      const gap = clamp(((target - current) / target) * 100);
      if (gap <= 0) continue;
      const minorLeagueBonus = competition.tier === 'minor' ? 12 : 0;
      const operationalRelevance = ['odds', 'statistics', 'lineups', 'injuries', 'players'].includes(kind) ? 10 : 0;
      const priorityScore = Math.round(gap * 0.5 + DATA_VALUE[kind] * 0.3 + 15 + minorLeagueBonus + operationalRelevance);
      tasks.push({
        model: MODEL,
        competitionId: competition.competitionId,
        leagueId: competition.externalId,
        kind,
        requestCost: REQUEST_COST[kind],
        current,
        target,
        gap,
        dataValue: DATA_VALUE[kind],
        priorityScore,
        tier: priorityTier(competition),
        reasons: [
          'BET365_VERIFIED',
          ...(competition.tier === 'minor' ? ['MINOR_LEAGUE_OPPORTUNITY'] : []),
          ...(gap >= 75 ? ['LARGE_KNOWLEDGE_GAP'] : []),
          ...(['odds', 'statistics', 'lineups', 'injuries', 'players'].includes(kind) ? ['HIGH_DECISION_VALUE'] : [])
        ]
      });
    }
  }

  tasks.sort((a, b) => a.tier - b.tier || b.priorityScore - a.priorityScore || a.kind.localeCompare(b.kind));
  let remaining = availableRequests;
  const selected = [];
  for (const task of tasks) {
    if (selected.length >= maxTasks || task.requestCost > remaining) continue;
    selected.push(task);
    remaining -= task.requestCost;
  }

  return {
    model: MODEL,
    competitionId: competition.competitionId || null,
    historicalKnowledge: historical,
    bet365Verified,
    availableHistoricalRequests: availableRequests,
    selectedRequestCost: selected.reduce((sum, item) => sum + item.requestCost, 0),
    remainingHistoricalRequests: remaining,
    tasks: selected,
    deferred: tasks.filter(task => !selected.includes(task)),
    blocked: blocker !== null,
    blocker,
    safety: { operationalReserveProtected: true, telegram: false, x: false, betting: false, payments: false }
  };
}

export function planGlobalIngestion(catalog = {}, coverageByCompetition = {}, options = {}) {
  const available = Math.max(0, Math.floor(number(options.availableHistoricalRequests, 0)));
  const competitions = list(catalog.competitions);
  const verifiedCompetitions = competitions.filter(hasVerifiedBet365Coverage);
  const candidates = verifiedCompetitions.map(competition => planCompetitionIngestion(
    competition,
    coverageByCompetition[competition.competitionId] || {},
    { ...options, availableHistoricalRequests: available, maxTasks: Math.max(1, available) }
  ));

  const flattened = candidates.flatMap(plan => plan.tasks);
  flattened.sort((a, b) => a.tier - b.tier || b.priorityScore - a.priorityScore || String(a.competitionId).localeCompare(String(b.competitionId)));
  let remaining = available;
  const selected = [];
  for (const task of flattened) {
    if (task.requestCost > remaining) continue;
    selected.push(task);
    remaining -= task.requestCost;
  }

  const blocker = available <= 0
    ? 'HISTORICAL_QUOTA_UNAVAILABLE'
    : (verifiedCompetitions.length === 0 ? 'BET365_COVERAGE_REQUIRED' : null);

  return {
    model: MODEL,
    generatedAt: new Date().toISOString(),
    availableHistoricalRequests: available,
    selectedRequestCost: selected.reduce((sum, task) => sum + task.requestCost, 0),
    remainingHistoricalRequests: remaining,
    tasks: selected,
    competitionsConsidered: competitions.length,
    competitionsEligible: verifiedCompetitions.length,
    blocked: blocker !== null,
    blocker,
    policy: {
      requireVerifiedBet365Coverage: true,
      prioritizeBet365VerifiedMinorLeagues: true,
      maximizeInformationValue: true,
      protectOperationalQuota: true,
      historicalScoreIsNotLiveVeto: true
    }
  };
}

export const FOOTBALL_INGESTION_PLANNER = Object.freeze({ MODEL, DATA_VALUE, REQUEST_COST });
