const { normalizeOpportunity } = require('../opportunities/opportunity-normalizer');
const { rankOpportunities } = require('../opportunities/opportunity-ranking');
const { calculateClv, calculateKelly, DEFAULT_SAFETY } = require('../opportunities/clv-kelly-engine');

const MODE = 'event-to-publishable-pick-orchestrator-v1';
const X_MAX_CHARS = 280;

function asEvents(input) {
  if (Array.isArray(input)) return input;
  if (Array.isArray(input?.events)) return input.events;
  if (Array.isArray(input?.opportunities)) return input.opportunities;
  if (input && typeof input === 'object') return [input];
  return [];
}

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function trimText(text, max = X_MAX_CHARS) {
  const chars = Array.from(String(text || '').normalize('NFC'));
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(0, max - 1)).join('').trimEnd()}…`;
}

function fixtureFrom(event) {
  const home = event.home || event.homeTeam || event.fixture?.home || event.match?.home || event.teams?.home || 'Equipo local';
  const away = event.away || event.awayTeam || event.fixture?.away || event.match?.away || event.teams?.away || 'Equipo visitante';
  return {
    home: String(home),
    away: String(away),
    label: event.match || event.fixture?.label || `${home} vs ${away}`,
    kickoff: event.kickoff || event.startTime || event.fixture?.kickoff || null,
    status: event.type || event.status || event.fixture?.status || 'PRE_MATCH',
    minute: event.minute || event.fixture?.minute || null,
    scoreline: event.scoreline || event.fixture?.scoreline || null
  };
}

function buildCanonicalPick(event, opportunity, clv, kelly) {
  const fixture = fixtureFrom(event);
  return {
    id: opportunity.opportunityId,
    mode: 'canonical-pick-v1',
    sport: event.sport || 'football',
    competition: event.competition || event.league || null,
    eventId: opportunity.eventId,
    fixture,
    market: { name: opportunity.market, selection: opportunity.selection },
    odds: {
      price: clv.entryOdd,
      referenceBookmaker: event.bookmaker || event.referenceBookmaker || 'bet365',
      currentMarketOdd: clv.currentMarketOdd,
      projectedClosingOdd: clv.projectedClosingOdd,
      fair: clv.fairOdd,
      verified: event.quoteStatus === 'VERIFICADA' || event.odds?.verified === true
    },
    intelligence: {
      betProScore: opportunity.overallScore,
      priority: opportunity.priority,
      confidencePct: opportunity.confidence,
      riskPct: opportunity.risk,
      expectedValuePct: opportunity.expectedValue,
      expectedEdgePct: opportunity.expectedEdge,
      clvPct: clv.clvPct,
      clvGrade: clv.grade,
      kellyRecommendedPct: kelly.recommendedPct,
      kellyRecommendedStake: kelly.recommendedStake
    },
    explanation: opportunity.explanation,
    editorial: {
      publishable: false,
      state: 'DRAFT_REVIEW',
      blocker: 'human_review_required',
      humanApprovalRequired: true,
      realBettingDisabled: true,
      autoPublishEnabled: false,
      telegramAutoSend: false
    },
    source: { opportunity, clv, kelly },
    generatedAt: new Date().toISOString()
  };
}

function composeTweetPreview(pick) {
  if (!pick) return '';
  return trimText(`🧠 BetPro AI Radar\n\n${pick.fixture.label}\n${pick.market.name} · ${pick.market.selection}\n\nScore: ${pick.intelligence.betProScore}/100 · EV: ${pick.intelligence.expectedValuePct >= 0 ? '+' : ''}${pick.intelligence.expectedValuePct}% · CLV: ${pick.intelligence.clvPct >= 0 ? '+' : ''}${pick.intelligence.clvPct}%\nStake demo Kelly: ${pick.intelligence.kellyRecommendedPct}%\n\nDraft para revisión humana. No se publica automáticamente.`);
}

function composeTelegramPreview(pick) {
  if (!pick) return '';
  return `💎 BETPRO AI · PICK DRAFT\n\n${pick.fixture.label}\n${pick.market.name} · ${pick.market.selection}\n\nScore: ${pick.intelligence.betProScore}/100\nEV: ${pick.intelligence.expectedValuePct >= 0 ? '+' : ''}${pick.intelligence.expectedValuePct}%\nCLV: ${pick.intelligence.clvPct >= 0 ? '+' : ''}${pick.intelligence.clvPct}% (${pick.intelligence.clvGrade})\nKelly demo: ${pick.intelligence.kellyRecommendedPct}%\n\nEstado: revisión humana obligatoria. No enviado a Telegram.`;
}

function metricsFrom(processed, picks) {
  const blocked = processed.filter(item => item.opportunity.blocked);
  return {
    receivedEvents: processed.length,
    normalizedEvents: processed.length,
    blockedOpportunities: blocked.length,
    discardedOpportunities: blocked.length,
    picksReadyForReview: picks.length,
    averageScore: round2(picks.reduce((sum, pick) => sum + pick.intelligence.betProScore, 0) / (picks.length || 1)),
    averageExpectedValuePct: round2(picks.reduce((sum, pick) => sum + pick.intelligence.expectedValuePct, 0) / (picks.length || 1)),
    bestPickId: picks[0]?.id || null
  };
}

async function orchestratePickPipeline(input = {}) {
  const events = asEvents(input);
  const processed = events.map((event, index) => {
    const opportunity = normalizeOpportunity(event, index);
    const clv = calculateClv(event);
    const kelly = calculateKelly(event);
    return { event, opportunity, clv, kelly };
  });
  const ranked = rankOpportunities(processed.map(item => item.opportunity));
  const byId = new Map(processed.map(item => [item.opportunity.opportunityId, item]));
  const picks = ranked
    .filter(opportunity => !opportunity.blocked)
    .map(opportunity => {
      const item = byId.get(opportunity.opportunityId);
      return buildCanonicalPick(item.event, opportunity, item.clv, item.kelly);
    });
  const bestPick = picks[0] || null;
  return {
    ok: true,
    mode: MODE,
    bestPick,
    picks,
    tweetPreview: composeTweetPreview(bestPick),
    telegramPreview: composeTelegramPreview(bestPick),
    metrics: metricsFrom(processed, picks),
    discarded: processed.filter(item => item.opportunity.blocked).map(item => item.opportunity),
    safety: { ...DEFAULT_SAFETY, autopublish: false, telegramPublish: false },
    generatedAt: new Date().toISOString()
  };
}

module.exports = { MODE, orchestratePickPipeline, buildCanonicalPick, composeTweetPreview, composeTelegramPreview };
