const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const REFERENCE_BOOKMAKER = 'Bet365';

function clean(value) { return String(value || '').trim(); }
function normalizedBookmaker(value) { return clean(value).toLowerCase().replace(/[^a-z0-9]/g, ''); }
function isBet365(value) { return normalizedBookmaker(value) === 'bet365'; }
function validIso(value) { const time = Date.parse(value); return Number.isFinite(time) ? new Date(time).toISOString() : null; }

function validateBet365ReferenceQuote(candidate = {}, nowMs = Date.now()) {
  const blockers = [];
  const eventId = clean(candidate.eventId || candidate.id);
  const kickoff = validIso(candidate.kickoff || candidate.startTime || candidate.startsAt);
  const market = clean(candidate.market);
  const selection = clean(candidate.selection);
  const bookmaker = clean(candidate.bookmaker);
  const quoteTimestamp = validIso(candidate.quoteTimestamp || candidate.timestamp);
  const decimalOdd = Number(candidate.decimalOdd ?? candidate.odd ?? candidate.price);

  if (!eventId) blockers.push('BET365_EVENT_ID_MISSING');
  if (!kickoff) blockers.push('BET365_KICKOFF_MISSING');
  if (!market) blockers.push('BET365_MARKET_MISSING');
  if (!selection) blockers.push('BET365_SELECTION_MISSING');
  if (!isBet365(bookmaker)) blockers.push('BET365_BOOKMAKER_IDENTITY_INVALID');
  if (!quoteTimestamp) blockers.push('BET365_QUOTE_TIMESTAMP_MISSING');
  if (!Number.isFinite(decimalOdd) || decimalOdd <= 1) blockers.push('BET365_DECIMAL_ODD_INVALID');

  if (kickoff) {
    const untilKickoff = Date.parse(kickoff) - nowMs;
    if (untilKickoff < 0 || untilKickoff > MAX_PREMATCH_HORIZON_MS) blockers.push('BET365_OUTSIDE_24H_WINDOW');
  }
  if (quoteTimestamp) {
    const ageMs = nowMs - Date.parse(quoteTimestamp);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > MAX_QUOTE_AGE_MS) blockers.push('BET365_QUOTE_STALE');
  }

  return {
    valid: blockers.length === 0,
    blockers: [...new Set(blockers)],
    quote: blockers.length ? null : {
      eventId,
      kickoff,
      market,
      selection,
      bookmaker: REFERENCE_BOOKMAKER,
      decimalOdd,
      quoteTimestamp,
      source: clean(candidate.source || candidate.provider || 'bet365-reference-provider')
    }
  };
}

function joinBet365Reference(opportunity = {}, referenceCandidate = {}, nowMs = Date.now()) {
  const validation = validateBet365ReferenceQuote(referenceCandidate, nowMs);
  if (!validation.valid) return { joined:false, blockers:validation.blockers, opportunity };
  const quote = validation.quote;
  const sameEvent = clean(opportunity.eventId || opportunity.id) === quote.eventId;
  const sameMarket = clean(opportunity.market) === quote.market;
  const sameSelection = clean(opportunity.selection) === quote.selection;
  const blockers = [];
  if (!sameEvent) blockers.push('BET365_EVENT_MISMATCH');
  if (!sameMarket) blockers.push('BET365_MARKET_MISMATCH');
  if (!sameSelection) blockers.push('BET365_SELECTION_MISMATCH');
  if (blockers.length) return { joined:false, blockers, opportunity };

  const availableOdds = Array.isArray(opportunity.availableOdds) ? opportunity.availableOdds.filter(item => !isBet365(item.bookmaker)) : [];
  availableOdds.push({ bookmaker:REFERENCE_BOOKMAKER, decimalOdd:quote.decimalOdd, quoteTimestamp:quote.quoteTimestamp, source:quote.source });
  return { joined:true, blockers:[], opportunity:{ ...opportunity, availableOdds, bet365Reference:quote } };
}

module.exports = { MAX_PREMATCH_HORIZON_MS, MAX_QUOTE_AGE_MS, REFERENCE_BOOKMAKER, isBet365, validateBet365ReferenceQuote, joinBet365Reference };
