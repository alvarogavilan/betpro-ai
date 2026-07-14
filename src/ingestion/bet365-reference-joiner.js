const contract = require('./bet365-reference-contract');

const { joinBet365Reference } = contract;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const CLUB_NOISE = /\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g;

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
function kickoffMs(value) { return Date.parse(value || ''); }
function sameTeams(opportunity = {}, event = {}) {
  return canonicalTeam(opportunity.homeTeam || opportunity.home) === canonicalTeam(event.homeTeam || event.home)
    && canonicalTeam(opportunity.awayTeam || opportunity.away) === canonicalTeam(event.awayTeam || event.away);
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
function joinBet365Feed(opportunities = [], feed = {}, nowMs = Date.now()) {
  const candidates = referenceCandidates(feed);
  let joined = 0;
  let teamMatches = 0;
  let fixtureMatches = 0;
  let marketSelectionMatches = 0;
  const enriched = opportunities.map(opportunity => {
    const teamCandidate = candidates.find(({ event }) => sameTeams(opportunity, event));
    if (teamCandidate) teamMatches += 1;
    const fixtureCandidate = candidates.find(({ event }) => sameFixture(opportunity, event));
    if (fixtureCandidate) fixtureMatches += 1;
    const match = candidates.find(({ event, quote }) => sameFixture(opportunity, event) && text(opportunity.market) === text(quote.market) && text(opportunity.selection) === text(quote.selection));
    if (!match) return opportunity;
    marketSelectionMatches += 1;
    const candidate = {
      eventId: opportunity.eventId,
      kickoff: opportunity.kickoff || opportunity.startTime,
      market: match.quote.market,
      selection: match.quote.selection,
      bookmaker: match.quote.bookmaker,
      decimalOdd: match.quote.decimalOdd,
      quoteTimestamp: match.quote.timestamp,
      source: feed.source || 'odds-api-io-bet365'
    };
    const result = joinBet365Reference(opportunity, candidate, nowMs);
    if (!result.joined) return opportunity;
    joined += 1;
    return result.opportunity;
  });
  return {
    opportunities: enriched,
    joined,
    unmatched: Math.max(0, opportunities.length - joined),
    diagnostics: { candidates: candidates.length, teamMatches, fixtureMatches, marketSelectionMatches }
  };
}

module.exports = { MAX_KICKOFF_SKEW_MS, CLUB_NOISE, canonicalTeam, sameTeams, sameFixture, joinBet365Feed };