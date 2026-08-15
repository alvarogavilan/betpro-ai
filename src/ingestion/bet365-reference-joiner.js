const contract = require('./bet365-reference-contract');

const { joinBet365Reference, isBet365 } = contract;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const CLUB_NOISE = /\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g;
const GENERIC_TEAM_TOKENS = new Set(['united','city','town','club','team','football','futbol','athletic','sporting']);
const RESULT_SELECTIONS = Object.freeze(['home','draw','away']);
const PROTECTED_RESULT_DEFINITIONS = Object.freeze([
  { market:'double_chance', selection:'home_or_draw', winSelections:['home','draw'], pushSelection:null, lossSelections:['away'] },
  { market:'double_chance', selection:'away_or_draw', winSelections:['away','draw'], pushSelection:null, lossSelections:['home'] },
  { market:'double_chance', selection:'home_or_away', winSelections:['home','away'], pushSelection:null, lossSelections:['draw'] },
  { market:'draw_no_bet', selection:'home', winSelections:['home'], pushSelection:'draw', lossSelections:['away'] },
  { market:'draw_no_bet', selection:'away', winSelections:['away'], pushSelection:'draw', lossSelections:['home'] }
]);

function text(value) { return String(value || '').trim(); }
function finite(value) { const number = Number(value); return Number.isFinite(number) ? number : null; }
function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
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
function oneEditApart(left, right) {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1) return false;
  if (left.length < 4 || right.length < 4) return false;
  if (left.slice(0, 2) !== right.slice(0, 2)) return false;
  const a = left.length <= right.length ? left : right;
  const b = left.length <= right.length ? right : left;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length === b.length) { i += 1; j += 1; }
    else { j += 1; }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits === 1;
}
function compatibleTeam(left, right) {
  const a = canonicalTeam(left), b = canonicalTeam(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aTokens = teamTokens(a), bTokens = teamTokens(b);
  const smaller = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const largerTokens = aTokens.length <= bTokens.length ? bTokens : aTokens;
  const larger = new Set(largerTokens);
  const distinctive = smaller.filter(token => token.length >= 5 && !GENERIC_TEAM_TOKENS.has(token));
  if (distinctive.length > 0 && smaller.every(token => larger.has(token))) return true;

  // Conservative provider spelling/transliteration tolerance. We only permit this fallback when
  // both canonical names have the same token count, all tokens can be paired one-to-one and at
  // most one token differs by a single edit. sameFixture() still requires BOTH teams plus kickoff,
  // so this fixes variants such as Al-Hazem/Al-Hazm without opening broad fuzzy matching.
  if (aTokens.length !== bTokens.length) return false;
  const used = new Set();
  let fuzzyMatches = 0;
  let distinctiveMatched = false;
  for (const token of aTokens) {
    let index = bTokens.findIndex((candidate, candidateIndex) => !used.has(candidateIndex) && candidate === token);
    if (index < 0) {
      index = bTokens.findIndex((candidate, candidateIndex) => !used.has(candidateIndex) && oneEditApart(token, candidate));
      if (index < 0) return false;
      fuzzyMatches += 1;
      if (fuzzyMatches > 1) return false;
    }
    const candidate = bTokens[index];
    if ((token.length >= 4 || candidate.length >= 4) && !GENERIC_TEAM_TOKENS.has(token) && !GENERIC_TEAM_TOKENS.has(candidate)) distinctiveMatched = true;
    used.add(index);
  }
  return fuzzyMatches === 1 && distinctiveMatched;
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
function normalizedResultProbabilities(opportunities = [], event = {}) {
  const rows = opportunities.filter(item => sameFixture(item, event) && text(item.market) === 'match_winner');
  const probabilities = new Map();
  for (const selection of RESULT_SELECTIONS) {
    const row = rows.find(item => text(item.selection) === selection && item.consensusTrace?.model === 'market-consensus-v1' && finite(item.modelProbabilityPct) !== null);
    if (!row) return null;
    probabilities.set(selection, Number(row.modelProbabilityPct) / 100);
  }
  const total = [...probabilities.values()].reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total) || total <= 0) return null;
  for (const selection of RESULT_SELECTIONS) probabilities.set(selection, probabilities.get(selection) / total);
  return { rows, probabilities };
}
function sourceQuality(rows = []) {
  const confidence = rows.map(item => finite(item.confidence)).filter(value => value !== null);
  const dataQuality = rows.map(item => finite(item.dataQuality)).filter(value => value !== null);
  const dispersion = rows.map(item => finite(item.consensusTrace?.dispersionPct)).filter(value => value !== null);
  return {
    confidence: confidence.length ? Math.min(...confidence) : 0,
    dataQuality: dataQuality.length ? Math.min(...dataQuality) : 0,
    dispersionPct: dispersion.length ? Math.max(...dispersion) : 0
  };
}
function derivedProtectedOpportunity(source, event, quote, definition, probabilities, quality, feed, nowMs) {
  const winProbability = definition.winSelections.reduce((sum, selection) => sum + (probabilities.get(selection) || 0), 0);
  const pushProbability = definition.pushSelection ? (probabilities.get(definition.pushSelection) || 0) : 0;
  const lossProbability = definition.lossSelections.reduce((sum, selection) => sum + (probabilities.get(selection) || 0), 0);
  const settledProbability = winProbability + lossProbability > 0 ? winProbability / (winProbability + lossProbability) : null;
  const decimalOdd = finite(quote.decimalOdd);
  if (settledProbability === null || decimalOdd === null || decimalOdd <= 1) return null;
  const expectedValue = (winProbability * decimalOdd) + pushProbability - 1;
  const expectedEdge = settledProbability - (1 / decimalOdd);
  const evidenceRisk = Math.max(0, 100 - Math.min(quality.confidence, quality.dataQuality));
  const risk = round2(Math.min(100, Math.max(lossProbability * 100, evidenceRisk + quality.dispersionPct)));
  const positive = expectedValue > 0 && expectedEdge > 0;
  const blockCodes = positive ? [] : [expectedValue <= 0 ? 'NON_POSITIVE_EXPECTED_VALUE' : null, expectedEdge <= 0 ? 'NON_POSITIVE_EDGE' : null].filter(Boolean);
  const { availableOdds, bet365Reference, bet365JoinDiagnostics, ...template } = source;
  const opportunity = {
    ...template,
    opportunityId:`PROTECTED-${source.eventId}-${definition.market}-${definition.selection}`.replace(/[^A-Za-z0-9_-]+/g, '-'),
    market:definition.market,
    selection:definition.selection,
    odd:decimalOdd,
    entryOdd:decimalOdd,
    currentOdd:decimalOdd,
    bookmaker:'Bet365',
    provider:'Bet365',
    quoteTimestamp:quote.timestamp || quote.quoteTimestamp,
    radarState:positive ? 'ANALYZE' : 'BLOCKED',
    ruleStatus:positive ? 'PASSED' : 'BLOCKED',
    modelProbabilityPct:round2(settledProbability * 100),
    winProbabilityPct:round2(winProbability * 100),
    pushProbabilityPct:round2(pushProbability * 100),
    lossProbabilityPct:round2(lossProbability * 100),
    fairOdd:round2(1 / settledProbability),
    expectedValue:round2(expectedValue * 100),
    expectedEdge:round2(expectedEdge * 100),
    confidence:round2(quality.confidence),
    dataQuality:round2(quality.dataQuality),
    risk,
    reasonCodes:blockCodes,
    blockedReasons:blockCodes,
    metricsSource:{
      odds:'Bet365',
      modelProbabilityPct:'derived_from_complete_match_winner_consensus',
      fairOdd:'settlement_adjusted_result_probability',
      expectedValue:'settlement_aware_expected_value',
      expectedEdge:'settlement_adjusted_market_edge',
      confidence:'source_match_winner_consensus',
      dataQuality:'source_match_winner_consensus',
      risk:'loss_probability_and_consensus_quality',
      mode:'market_consensus_v1'
    },
    consensusTrace:{
      model:'protected-result-from-match-winner-consensus-v1',
      sourceMarket:'match_winner',
      sourceSelections:Object.fromEntries(RESULT_SELECTIONS.map(selection => [selection, round2((probabilities.get(selection) || 0) * 100)])),
      targetMarket:definition.market,
      targetSelection:definition.selection,
      winProbabilityPct:round2(winProbability * 100),
      pushProbabilityPct:round2(pushProbability * 100),
      lossProbabilityPct:round2(lossProbability * 100),
      settlement:definition.market === 'draw_no_bet' ? 'DRAW_RETURNS_STAKE' : 'BINARY_WIN_LOSS',
      formulas:{
        modelProbabilityPct:'win / (win + loss)',
        expectedValue:'winProbability * decimalOdd + pushProbability - 1',
        expectedEdge:'settledWinProbability - impliedProbability'
      },
      sourceConsensusQuality:quality
    }
  };
  const candidate = {
    eventId:source.eventId,
    kickoff:source.kickoff || source.startTime || source.startsAt,
    market:definition.market,
    selection:definition.selection,
    bookmaker:quote.bookmaker,
    decimalOdd,
    quoteTimestamp:quote.timestamp || quote.quoteTimestamp,
    source:feed.source || 'odds-api-io-bet365'
  };
  const joined = joinBet365Reference(opportunity, candidate, nowMs);
  return joined.joined ? joined.opportunity : null;
}
function deriveProtectedResultOpportunities(opportunities = [], feed = {}, nowMs = Date.now()) {
  const derived = [];
  const seen = new Set(opportunities.map(item => [text(item.eventId), text(item.market), text(item.selection)].join('|')));
  for (const event of Array.isArray(feed.events) ? feed.events : []) {
    const result = normalizedResultProbabilities(opportunities, event);
    if (!result) continue;
    const quality = sourceQuality(result.rows);
    for (const definition of PROTECTED_RESULT_DEFINITIONS) {
      const quote = (Array.isArray(event.odds) ? event.odds : []).find(item => isBet365(item.bookmaker) && text(item.market) === definition.market && text(item.selection) === definition.selection);
      const key = [text(result.rows[0]?.eventId), definition.market, definition.selection].join('|');
      if (!quote || seen.has(key)) continue;
      const opportunity = derivedProtectedOpportunity(result.rows[0], event, quote, definition, result.probabilities, quality, feed, nowMs);
      if (!opportunity) continue;
      seen.add(key);
      derived.push(opportunity);
    }
  }
  return derived;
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
const MAX_JOIN_DIAGNOSTIC_SAMPLES = 50;
function fixtureResolutionKey(opportunity = {}) {
  return [
    text(opportunity.eventId),
    canonicalTeam(opportunity.homeTeam || opportunity.home),
    canonicalTeam(opportunity.awayTeam || opportunity.away),
    text(opportunity.kickoff || opportunity.startTime || opportunity.startsAt)
  ].join('|');
}
function buildFixtureResolution(opportunity = {}, candidates = []) {
  const teamCandidate = candidates.find(({ event }) => sameTeams(opportunity, event)) || null;
  const fixtureCandidates = candidates.filter(({ event }) => sameFixture(opportunity, event));
  const bet365ByMarketSelection = new Map();
  for (const candidate of fixtureCandidates) {
    const quote = candidate.quote || {};
    if (!isBet365(quote.bookmaker)) continue;
    const key = [text(quote.market), text(quote.selection)].join('|');
    if (!bet365ByMarketSelection.has(key)) bet365ByMarketSelection.set(key, candidate);
  }
  return { teamCandidate, fixtureCandidate: fixtureCandidates[0] || null, bet365ByMarketSelection, nearest: null };
}
function joinBet365Feed(opportunities = [], feed = {}, nowMs = Date.now()) {
  const candidates = referenceCandidates(feed);
  const fixtureCache = new Map();
  let joined = 0;
  let teamMatches = 0;
  let fixtureMatches = 0;
  let marketSelectionMatches = 0;
  let unmatchedDiagnosticsTotal = 0;
  const unmatchedDetails = [];
  const enriched = [];
  for (const opportunity of opportunities) {
    const fixtureKey = fixtureResolutionKey(opportunity);
    let resolution = fixtureCache.get(fixtureKey);
    if (!resolution) {
      resolution = buildFixtureResolution(opportunity, candidates);
      fixtureCache.set(fixtureKey, resolution);
    }
    if (resolution.teamCandidate) teamMatches += 1;
    if (resolution.fixtureCandidate) fixtureMatches += 1;
    const matchKey = [text(opportunity.market), text(opportunity.selection)].join('|');
    const match = resolution.bet365ByMarketSelection.get(matchKey) || null;
    if (!match) {
      unmatchedDiagnosticsTotal += 1;
      if (unmatchedDetails.length < MAX_JOIN_DIAGNOSTIC_SAMPLES) {
        if (resolution.nearest === null) resolution.nearest = nearestCandidates(opportunity, candidates);
        unmatchedDetails.push({
          eventId: opportunity.eventId || null,
          target: targetDiagnostic(opportunity),
          nearestCandidates: resolution.nearest
        });
      }
      enriched.push({ ...opportunity, bet365JoinDiagnostics: unmatchedDetails.length <= MAX_JOIN_DIAGNOSTIC_SAMPLES ? unmatchedDetails[unmatchedDetails.length - 1] : { eventId: opportunity.eventId || null, target: targetDiagnostic(opportunity), diagnosticsSampled: false } });
      continue;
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
      unmatchedDiagnosticsTotal += 1;
      const detail = {
        eventId: opportunity.eventId || null,
        target: targetDiagnostic(opportunity),
        contractReason: result.reason || 'bet365_reference_contract_rejected',
        contractBlockers: result.blockers || [],
        nearestCandidates: [candidateDiagnostic(opportunity, match)]
      };
      if (unmatchedDetails.length < MAX_JOIN_DIAGNOSTIC_SAMPLES) unmatchedDetails.push(detail);
      enriched.push({ ...opportunity, bet365JoinDiagnostics: detail });
      continue;
    }
    joined += 1;
    enriched.push(result.opportunity);
  }
  const derived = deriveProtectedResultOpportunities(enriched, feed, nowMs);
  return {
    opportunities: [...enriched, ...derived],
    joined,
    unmatched: Math.max(0, opportunities.length - joined),
    diagnostics: {
      candidates: candidates.length,
      fixtureResolutionCacheEntries: fixtureCache.size,
      teamMatches,
      fixtureMatches,
      marketSelectionMatches,
      protectedResultMarketsDerived: derived.length,
      protectedResultFamilies: [...new Set(derived.map(item => item.market))],
      unmatchedDiagnosticsTotal,
      unmatchedDetailsTruncated: Math.max(0, unmatchedDiagnosticsTotal - unmatchedDetails.length),
      unmatchedDetails
    }
  };
}

module.exports = {
  MAX_KICKOFF_SKEW_MS,
  CLUB_NOISE,
  GENERIC_TEAM_TOKENS,
  RESULT_SELECTIONS,
  PROTECTED_RESULT_DEFINITIONS,
  canonicalTeam,
  teamTokens,
  oneEditApart,
  compatibleTeam,
  sameTeams,
  sameFixture,
  normalizedResultProbabilities,
  deriveProtectedResultOpportunities,
  candidateDiagnostic,
  nearestCandidates,
  joinBet365Feed
};