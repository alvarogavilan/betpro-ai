const MAX_LIVE_QUOTE_AGE_MS = 90 * 1000;

const MARKET_ALIASES = Object.freeze({
  'NEXT GOAL':'next_goal',
  'TEAM TO SCORE':'team_to_score',
  'TOTAL GOALS':'total_goals',
  'OVER/UNDER':'total_goals',
  'BOTH TEAMS TO SCORE':'btts',
  'BTTS':'btts',
  'ASIAN HANDICAP':'asian_handicap',
  'TOTAL CORNERS':'total_corners',
  'CORNERS':'total_corners',
  'TOTAL CARDS':'total_cards',
  'CARDS':'total_cards',
  'TOTAL SHOTS':'total_shots',
  'SHOTS ON TARGET':'shots_on_target'
});

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed) ? parsed : null; }
function canonicalMarket(value){ const normalized=text(value).toUpperCase().replace(/\s+/g,' '); return MARKET_ALIASES[normalized] || null; }
function canonicalSelection(value){
  const normalized=text(value).toLowerCase().replace(/\s+/g,'_');
  const aliases={ '1':'home','2':'away','x':'draw','yes':'yes','no':'no','over':'over','under':'under','home':'home','away':'away','draw':'draw','none':'none' };
  return aliases[normalized] || normalized || null;
}
function freshTimestamp(market={},payload={},nowMs=Date.now()){
  const timestamp=market.updatedAt || market.timestamp || payload.updatedAt || payload.timestamp || null;
  const parsed=Date.parse(timestamp || '');
  const ageMs=nowMs-parsed;
  return Number.isFinite(parsed) && ageMs>=0 && ageMs<=MAX_LIVE_QUOTE_AGE_MS ? new Date(parsed).toISOString() : null;
}
function quoteRows(market={}){
  if(Array.isArray(market.odds)) return market.odds;
  if(Array.isArray(market.selections)) return market.selections;
  return [];
}
function normalizeRow(row={},marketName,period,timestamp){
  const decimalOdd=number(row.decimalOdd ?? row.odds ?? row.price ?? row.odd);
  const selection=canonicalSelection(row.selection ?? row.name ?? row.outcome ?? row.side);
  const line=number(row.line ?? row.handicap ?? row.total);
  if(!selection || !Number.isFinite(decimalOdd) || decimalOdd<=1) return null;
  return { bookmaker:'Bet365',market:marketName,period:text(row.period || period || 'live').toLowerCase(),selection,line,timestamp,decimalOdd };
}
function normalizeBet365LiveQuotes(payload={},nowMs=Date.now()){
  const markets=payload?.bookmakers?.Bet365;
  if(!Array.isArray(markets)) return [];
  const quotes=[];
  for(const market of markets){
    const marketName=canonicalMarket(market?.name || market?.market);
    const timestamp=freshTimestamp(market,payload,nowMs);
    if(!marketName || !timestamp) continue;
    for(const row of quoteRows(market)){
      const quote=normalizeRow(row,marketName,market?.period,timestamp);
      if(quote) quotes.push(quote);
    }
  }
  return quotes;
}
function candidateMarket(candidate={}){
  const aliases={ total_goals_live:'total_goals',btts_live:'btts',corners_live:'total_corners',cards_live:'total_cards',shots_live:'total_shots',asian_handicap_live:'asian_handicap' };
  return aliases[candidate.market] || candidate.market || null;
}
function verifyBet365LiveCandidate(candidate={},quotes=[]){
  const market=candidateMarket(candidate);
  const selection=canonicalSelection(candidate.selection);
  const requestedLine=number(candidate.line);
  const matches=quotes.filter(quote=>quote.bookmaker==='Bet365' && quote.market===market && quote.selection===selection && (requestedLine===null || quote.line===requestedLine));
  if(!matches.length) return { verified:false,status:'BET365_LIVE_QUOTE_MISSING',quote:null };
  const quote=matches.sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))[0];
  return { verified:true,status:'BET365_LIVE_QUOTE_VERIFIED',quote,humanReviewRequired:true };
}

module.exports={ MAX_LIVE_QUOTE_AGE_MS,MARKET_ALIASES,canonicalMarket,canonicalSelection,freshTimestamp,normalizeBet365LiveQuotes,verifyBet365LiveCandidate };
