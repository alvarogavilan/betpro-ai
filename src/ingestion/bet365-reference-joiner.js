const contract = require('./bet365-reference-contract');

const { joinBet365Reference } = contract;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;

function text(value) { return String(value || '').trim(); }
function canonicalTeam(value) {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function distinctiveTokens(value) {
  return canonicalTeam(value).split(' ').filter(token => token.length >= 5);
}
function sameTeam(left, right) {
  const a = canonicalTeam(left);
  const b = canonicalTeam(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aTokens = distinctiveTokens(a);
  const bTokens = distinctiveTokens(b);
  if (!aTokens.length || !bTokens.length) return false;
  const shorter = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const longer = new Set(aTokens.length <= bTokens.length ? bTokens : aTokens);
  return shorter.every(token => longer.has(token));
}
function kickoffMs(value) { return Date.parse(value || ''); }
function sameFixture(opportunity = {}, event = {}) {
  const homeMatch = sameTeam(opportunity.homeTeam || opportunity.home, event.homeTeam || event.home);
  const awayMatch = sameTeam(opportunity.awayTeam || opportunity.away, event.awayTeam || event.away);
  const left = kickoffMs(opportunity.kickoff || opportunity.startTime || opportunity.startsAt);
  const right = kickoffMs(event.startsAt || event.kickoff || event.startTime);
  return homeMatch && awayMatch && Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= MAX_KICKOFF_SKEW_MS;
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
  const enriched = opportunities.map(opportunity => {
    const match = candidates.find(({ event, quote }) => sameFixture(opportunity, event) && text(opportunity.market) === text(quote.market) && text(opportunity.selection) === text(quote.selection));
    if (!match) return opportunity;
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
  return { opportunities: enriched, joined, unmatched: Math.max(0, opportunities.length - joined) };
}

module.exports = { MAX_KICKOFF_SKEW_MS, canonicalTeam, distinctiveTokens, sameTeam, sameFixture, joinBet365Feed };