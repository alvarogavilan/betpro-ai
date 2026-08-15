from pathlib import Path
import re

# 1) Make Bet365 decisive-potential evaluation linear per scan instead of rescanning
# the full accepted set once per event.
p = Path('src/ingestion/feed-pipeline.js')
s = p.read_text()
old = '''function eventHasBet365DecisivePotential(accepted,eventId){
  const rowsForEvent=accepted.filter(row=>String(row.eventId)===String(eventId));
  const byMarket=new Map();
  for(const row of rowsForEvent){const key=consensusKey(row);if(!byMarket.has(key))byMarket.set(key,[]);byMarket.get(key).push(row);}
  for(const rows of byMarket.values()){
    const required=requiredSelections(rows[0]);
    if(!required)continue;
    const byBook=new Map();
    for(const row of rows){const bookKey=canonicalBookmakerKey(row.bookmaker);if(bookKey==='bet365')continue;if(!byBook.has(bookKey))byBook.set(bookKey,new Set());byBook.get(bookKey).add(canonicalSelection(row.selection));}
    let complete=0;
    for(const selections of byBook.values())if(required.every(selection=>selections.has(selection)))complete+=1;
    if(complete>=MIN_VALID_BOOKMAKERS-1)return true;
  }
  return false;
}'''
new = '''function buildBet365DecisivePotentialIndex(accepted=[]){
  const byEvent=new Map();
  for(const row of Array.isArray(accepted)?accepted:[]){
    const eventId=String(row.eventId),marketKey=consensusKey(row),bookKey=canonicalBookmakerKey(row.bookmaker);
    if(bookKey==='bet365')continue;
    if(!byEvent.has(eventId))byEvent.set(eventId,new Map());
    const markets=byEvent.get(eventId);
    if(!markets.has(marketKey))markets.set(marketKey,{sample:row,byBook:new Map()});
    const market=markets.get(marketKey);
    if(!market.byBook.has(bookKey))market.byBook.set(bookKey,new Set());
    market.byBook.get(bookKey).add(canonicalSelection(row.selection));
  }
  const decisive=new Set();
  for(const[eventId,markets]of byEvent.entries()){
    for(const market of markets.values()){
      const required=requiredSelections(market.sample);
      if(!required)continue;
      let complete=0;
      for(const selections of market.byBook.values()){
        if(required.every(selection=>selections.has(selection)))complete+=1;
        if(complete>=MIN_VALID_BOOKMAKERS-1){decisive.add(eventId);break;}
      }
      if(decisive.has(eventId))break;
    }
  }
  return decisive;
}
function eventHasBet365DecisivePotential(accepted,eventId,index=null){
  const decisive=index instanceof Set?index:buildBet365DecisivePotentialIndex(accepted);
  return decisive.has(String(eventId));
}'''
if old not in s:
    raise SystemExit('eventHasBet365DecisivePotential anchor not found')
s = s.replace(old, new, 1)
old = "const uniqueEventCandidates=[...new Map(uncovered.map(item=>[String(item.eventId),item])).values()];\n  const decisiveEventCandidates=uniqueEventCandidates.filter(item=>eventHasBet365DecisivePotential(inline.opportunities,item.eventId)).slice(0,12);"
new = "const uniqueEventCandidates=[...new Map(uncovered.map(item=>[String(item.eventId),item])).values()];\n  const decisivePotentialEventIds=buildBet365DecisivePotentialIndex(inline.opportunities);\n  const decisiveEventCandidates=uniqueEventCandidates.filter(item=>decisivePotentialEventIds.has(String(item.eventId))).slice(0,12);"
if old not in s:
    raise SystemExit('primary decisive candidate anchor not found')
s = s.replace(old, new, 1)
old = "const impossibleEventIds=new Set([...new Set(stillUncovered.map(item=>String(item.eventId)))].filter(eventId=>!eventHasBet365DecisivePotential(inline.opportunities,eventId)));"
new = "const impossibleEventIds=new Set([...new Set(stillUncovered.map(item=>String(item.eventId)))].filter(eventId=>!decisivePotentialEventIds.has(eventId)));"
if old not in s:
    raise SystemExit('fallback impossible-event anchor not found')
s = s.replace(old, new, 1)
p.write_text(s)

# 2) Cache expensive fuzzy fixture resolution once per fixture instead of repeating
# sameTeams/sameFixture/candidate sorting for every market-selection-bookmaker row.
p = Path('src/ingestion/bet365-reference-joiner.js')
s = p.read_text()
pattern = re.compile(r"function joinBet365Feed\(opportunities = \[\], feed = \{\}, nowMs = Date\.now\(\)\) \{[\s\S]*?\n\}\n\nmodule\.exports = \{")
match = pattern.search(s)
if not match:
    raise SystemExit('joinBet365Feed block not found')
replacement = '''const MAX_JOIN_DIAGNOSTIC_SAMPLES = 50;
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

module.exports = {'''
s = s[:match.start()] + replacement + s[match.end():]
p.write_text(s)

# Runtime marker to prove the exact build is live.
p = Path('wrangler.toml')
s = p.read_text()
s = s.replace('scoped-known-429-recovery-v114-2026-08-15', 'indexed-prematch-cpu-v115-2026-08-15')
s = s.replace('2026-08-15-scoped-known-429-recovery-v114', '2026-08-15-indexed-prematch-cpu-v115')
p.write_text(s)
