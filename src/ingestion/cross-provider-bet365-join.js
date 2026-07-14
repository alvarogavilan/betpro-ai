const contract = require('./bet365-reference-contract');

const { validateBet365ReferenceQuote } = contract;
const MAX_KICKOFF_DRIFT_MS = 10 * 60 * 1000;

function clean(value) { return String(value || '').trim(); }
function teamKey(value) {
  return clean(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|afc|sc|club|football|futbol|deportivo|calcio)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function kickoffMs(item = {}) {
  return Date.parse(item.kickoff || item.startTime || item.startsAt || '');
}
function sameFixture(opportunity = {}, event = {}) {
  const leftKickoff = kickoffMs(opportunity);
  const rightKickoff = kickoffMs(event);
  if (!Number.isFinite(leftKickoff) || !Number.isFinite(rightKickoff)) return false;
  if (Math.abs(leftKickoff - rightKickoff) > MAX_KICKOFF_DRIFT_MS) return false;
  return teamKey(opportunity.homeTeam) === teamKey(event.homeTeam || event.home) &&
    teamKey(opportunity.awayTeam) === teamKey(event.awayTeam || event.away);
}
function referenceCandidates(feed = {}, nowMs = Date.now()) {
  const output = [];
  for (const event of Array.isArray(feed.events) ? feed.events : []) {
    for (const quote of Array.isArray(event.odds) ? event.odds : []) {
      const candidate = {
        eventId: clean(event.id || event.eventId),
        kickoff: event.startsAt || event.kickoff || event.startTime,
        homeTeam: event.homeTeam || event.home,
        awayTeam: event.awayTeam || event.away,
        market: quote.market,
        selection: quote.selection,
        bookmaker: quote.bookmaker,
        decimalOdd: quote.decimalOdd,
        quoteTimestamp: quote.timestamp || quote.quoteTimestamp,
        source: feed.source || 'odds-api-io-bet365'
      };
      const validation = validateBet365ReferenceQuote(candidate, nowMs);
      if (validation.valid) output.push({ ...candidate, validatedQuote: validation.quote });
    }
  }
  return output;
}
function joinBet365References(opportunities = [], feed = {}, nowMs = Date.now()) {
  const references = referenceCandidates(feed, nowMs);
  let joined = 0;
  const output = opportunities.map(opportunity => {
    const match = references.find(reference =>
      sameFixture(opportunity, reference) &&
      clean(opportunity.market) === clean(reference.market) &&
      clean(opportunity.selection) === clean(reference.selection)
    );
    if (!match) return opportunity;
    joined += 1;
    const availableOdds = Array.isArray(opportunity.availableOdds)
      ? opportunity.availableOdds.filter(item => clean(item.bookmaker).toLowerCase() !== 'bet365')
      : [];
    availableOdds.push({
      bookmaker: 'Bet365',
      decimalOdd: match.validatedQuote.decimalOdd,
      quoteTimestamp: match.validatedQuote.quoteTimestamp,
      source: match.validatedQuote.source
    });
    return {
      ...opportunity,
      availableOdds,
      bet365Reference: match.validatedQuote,
      referenceBookmakerOdd: match.validatedQuote.decimalOdd,
      referenceBookmaker: 'Bet365'
    };
  });
  return { opportunities: output, joined, referencesAvailable: references.length };
}

module.exports = { MAX_KICKOFF_DRIFT_MS, teamKey, sameFixture, referenceCandidates, joinBet365References };
