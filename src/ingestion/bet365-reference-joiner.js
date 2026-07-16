const contract = require('./bet365-reference-contract');

const { joinBet365Reference, isBet365 } = contract;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const CLUB_NOISE = /\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g;
const GENERIC_TEAM_TOKENS = new Set(['united','city','town','club','team','football','futbol','athletic','sporting']);

function text(value) { return String(value || '').trim(); }
function canonicalTeam(value) {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(CLUB_NOISE, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function teamTokens(value) { return canonicalTeam(value).split(' ').filter(Boolean); }
function compatibleTeam(left, right) {
  const a = canonicalTeam(left), b = canonicalTeam(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aTokens = teamTokens(a), bTokens = teamTokens(b);
  const smaller = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const larger = new Set(aTokens.length <= bTokens.length ? bTokens : aTokens);
  const distinctive = smaller.filter(token => token.length >= 5 && !GENERIC_TEAM_TOKENS.has(token));
  return distinctive.length > 0 && smaller.every(token => larger.has(token));
}
function kickoffMs(value) { return Date.parse(value || ''); }
function sameTeams(opportunity = {}, event = {}) {
  return compatibleTeam(opportunity.homeTeam || opportunity.home, event.homeTeam || event.home)
    && compatibleTeam(opportunity.awayTeam || opportunity.away, event.awayTeam || event.away);
}
function sameFixture(opportunity = {}, event = {}) {
  const left = kickoffMs(opportunity.kickoff || opportunity.startTime || opportunity.startsAt);
  const right = kickoffMs(event.startsAt || event.kickoff || event.startTime);
  return sameTeams(opportunity, event) && Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= MAX_KICKOFF_SKEW_MS;
}
function referenceCandidates(feed = {}) {
  const rows = [];
  for (const event of Array.isArray(feed.events) ? feed.events : []) {
    for (const quote of Array.isArray(event.odds) ? event.odds : []) rows.push({ event, quote });
  }
  return rows;
}
function candidateDiagnostic(opportunity = {}, candidate = {}) {
  const event = candidate.event || {};
  const quote = candidate.quote || {};
  const targetKickoff = kickoffMs(opportunity.kickoff || opportunity.startTime || opportunity.startsAt);
  const candidateKickoff = kickoffMs(event.startsAt || event.kickoff || event.startTime);
  return {
    eventId: text(event.id || event.eventId) || null,
    homeTeam: text(event.homeTeam || event.home) || null,
    awayTeam: text(event.awayTeam || event.away) || null,
    kickoff: text(event.startsAt || event.kickoff || event.startTime) || null,
    kickoffSkewMinutes: Number.isFinite(targetKickoff) && Number.isFinite(candidateKickoff) ? Math.round(Math.abs(targetKickoff - candidateKickoff) / 60000) : null,
    homeCompatible: compatibleTeam(opportunity.homeTeam || opportunity.home, event.homeTeam || event.home),
    awayCompatible: compatibleTeam(opportunity.awayTeam || opportunity.away, event.awayTeam || event.away),
    fixtureCompatible: sameFixture(opportunity, event),
    bookmaker: text(quote.bookmaker) || null,
    market: text(quote.market) || null,
    selection: text(quote.selection) || null,
    marketCompatible: text(opportunity.market) === text(quote.market),
    selectionCompatible: text(opportunity.selection) === text(quote.selection)
  };
}
function nearestCandidates(opportunity = {}, candidates = [], limit = 5) {
  const targetKickoff = kickoffMs(opportunity.kickoff || opportunity.startTime || opportunity.startsAt);
  const unique = new Map();
  for (const candidate of candidates) {
    const event = candidate.event || {};
    const key = text(event.id || event.eventId) || [text(event.homeTeam || event.home), text(event.awayTeam || event.away), text(event.startsAt || event.kickoff || event.startTime)].join('|');
    if (!unique.has(key)) unique.set(key, candidate);
  }
  return [...unique.values()]
    .sort((a, b) => {
      const aEvent = a.event || {}, bEvent = b.event || {};
      const aKickoff = kickoffMs(aEvent.startsAt || aEvent.kickoff || aEvent.startTime);
      const bKickoff = kickoffMs(bEvent.startsAt || bEvent.kickoff || bEvent.startTime);
      const aTeamPenalty = sameTeams(opportunity, aEvent) ? 0 : 1;
      const bTeamPenalty = sameTeams(opportunity, bEvent) ? 0 : 1;
      if (aTeamPenalty !== bTeamPenalty) return aTeamPenalty - bTeamPenalty;
      const aSkew = Number.isFinite(targetKickoff) && Number.isFinite(aKickoff) ? Math.abs(targetKickoff - aKickoff) : Number.MAX_SAFE_INTEGER;
      const bSkew = Number.isFinite(targetKickoff) && Number.isFinite(bKickoff) ? Math.abs(targetKickoff - bKickoff) : Number.MAX_SAFE_INTEGER;
      return aSkew - bSkew;
    })
    .slice(0, limit)
    .map(candidate => candidateDiagnostic(opportunity, candidate));
}
function targetDiagnostic(opportunity = {}) {
  return {
    homeTeam: text(opportunity.homeTeam || opportunity.home) || null,
    awayTeam: text(opportunity.awayTeam || opportunity.away) || null,
    kickoff: text(opportunity.kickoff || opportunity.startTime || opportunity.startsAt) || null,
    market: text(opportunity.market) || null,
    selection: text(opportunity.selection) || null
  };
}
function joinBet365Feed(opportunities = [], feed = {}, nowMs = Date.now()) {
  const candidates = referenceCandidates(feed);
  let joined = 0;
  let teamMatches = 0;
  let fixtureMatches = 0;
  let marketSelectionMatches = 0;
  const unmatchedDetails = [];
  const enriched = opportunities.map(opportunity => {
    const teamCandidate = candidates.find(({ event }) => sameTeams(opportunity, event));
    if (teamCandidate) teamMatches += 1;
    const fixtureCandidate = candidates.find(({ event }) => sameFixture(opportunity, event));
    if (fixtureCandidate) fixtureMatches += 1;
    const match = candidates.find(({ event, quote }) => sameFixture(opportunity, event) && isBet365(quote.bookmaker) && text(opportunity.market) === text(quote.market) && text(opportunity.selection) === text(quote.selection));
    if (!match) {
      const detail = {
        eventId: opportunity.eventId || null,
        target: targetDiagnostic(opportunity),
        nearestCandidates: nearestCandidates(opportunity, candidates)
      };
      unmatchedDetails.push(detail);
      return { ...opportunity, bet365JoinDiagnostics: detail };
    }
    marketSelectionMatches += 1;
    const candidate = {
      eventId: opportunity.eventId,
      kickoff: opportunity.kickoff || opportunity.startTime || opportunity.startsAt,
      market: match.quote.market,
      selection: match.quote.selection,
      bookmaker: match.quote.bookmaker,
      decimalOdd: match.quote.decimalOdd,
      quoteTimestamp: match.quote.timestamp || match.quote.quoteTimestamp,
      source: feed.source || 'odds-api-io-bet365'
    };
    const result = joinBet365Reference(opportunity, candidate, nowMs);
    if (!result.joined) {
      const detail = {
        eventId: opportunity.eventId || null,
        target: targetDiagnostic(opportunity),
        contractReason: result.reason || 'bet365_reference_contract_rejected',
        contractBlockers: result.blockers || [],
        nearestCandidates: [candidateDiagnostic(opportunity, match)]
      };
      unmatchedDetails.push(detail);
      return { ...opportunity, bet365JoinDiagnostics: detail };
    }
    joined += 1;
    return result.opportunity;
  });
  return {
    opportunities: enriched,
    joined,
    unmatched: Math.max(0, opportunities.length - joined),
    diagnostics: { candidates: candidates.length, teamMatches, fixtureMatches, marketSelectionMatches, unmatchedDetails }
  };
}

module.exports = { MAX_KICKOFF_SKEW_MS, CLUB_NOISE, GENERIC_TEAM_TOKENS, canonicalTeam, teamTokens, compatibleTeam, sameTeams, sameFixture, candidateDiagnostic, nearestCandidates, joinBet365Feed };
