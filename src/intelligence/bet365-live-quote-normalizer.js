const MAX_LIVE_QUOTE_AGE_MS = 60 * 1000;
const MAX_PICK_QUOTE_AGE_MS = 900 * 1000;

const MARKET_ALIASES = Object.freeze({
  'NEXT GOAL':'next_goal','NEXT TEAM TO SCORE':'next_goal','TEAM TO SCORE NEXT':'next_goal','TO SCORE NEXT':'next_goal','TEAM TO SCORE':'team_to_score',
  'TOTAL GOALS':'total_goals','TOTALS':'total_goals','OVER/UNDER':'total_goals','GOALS OVER/UNDER':'total_goals',
  'BOTH TEAMS TO SCORE':'btts','BTTS':'btts','ASIAN HANDICAP':'asian_handicap','SPREAD':'asian_handicap','SPREADS':'asian_handicap','HANDICAP':'asian_handicap',
  'TOTAL CORNERS':'total_corners','CORNERS':'total_corners','TOTAL CARDS':'total_cards','CARDS':'total_cards','TOTAL SHOTS':'total_shots','SHOTS ON TARGET':'shots_on_target'
});
const OUTCOME_KEYS = Object.freeze(['home','draw','away','yes','no','over','under','none']);
const LINE_REQUIRED_MARKETS = new Set(['total_goals','asian_handicap','total_corners','total_cards','total_shots','shots_on_target']);

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function number(value){ if(value===null||value===undefined||value==='') return null; const parsed=Number(value); return Number.isFinite(parsed) ? parsed : null; }
function canonicalBookmaker(value){ const raw=text(value),normalized=raw.toUpperCase().replace(/\s+/g,' ').trim(); if(normalized==='BET365'||normalized==='BET365 (NO LATENCY)') return 'Bet365'; return raw; }
function isBet365Bookmaker(value){ return canonicalBookmaker(value)==='Bet365'; }
function bet365FeedPriority(quote={}){ return text(quote?.sourceBookmaker).toLowerCase()==='bet365 (no latency)' ? 1 : 0; }
function canonicalMarket(value){
  const normalized=text(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
  if(MARKET_ALIASES[normalized]) return MARKET_ALIASES[normalized];
  if(/\bNEXT\b/.test(normalized) && /\b(GOAL|SCORE)\b/.test(normalized)) return 'next_goal';
  if(/\bBOTH TEAMS\b/.test(normalized) && /\bSCORE\b/.test(normalized)) return 'btts';
  if(/\bASIAN\b/.test(normalized) && /\bHANDICAP\b/.test(normalized)) return 'asian_handicap';
  if(/\bSPREADS?\b/.test(normalized)) return 'asian_handicap';
  // Exact allow-list for the ordinary O/U totals family. Do not collapse arbitrary
  // "total goals ..." side markets into the main totals identity.
  if(/^TOTALS?(?:\s+(?:HT|1H|1ST HALF|FIRST HALF|2H|2ND HALF|SECOND HALF))?$/.test(normalized)) return 'total_goals';
  if(/^(?:GOALS\s+)?OVER\/UNDER(?:\s+(?:HT|1H|1ST HALF|FIRST HALF|2H|2ND HALF|SECOND HALF))?$/.test(normalized)) return 'total_goals';
  if(/^TOTAL GOALS(?:\s+(?:HT|1H|1ST HALF|FIRST HALF|2H|2ND HALF|SECOND HALF))?$/.test(normalized)) return 'total_goals';
  if(/^(?:FIRST|1ST) HALF TOTAL GOALS$/.test(normalized)) return 'total_goals';
  if(/^(?:SECOND|2ND) HALF TOTAL GOALS$/.test(normalized)) return 'total_goals';
  if(/^TOTAL CORNERS(?:\s+(?:HT|1H|1ST HALF|FIRST HALF|2H|2ND HALF|SECOND HALF))?$/.test(normalized)) return 'total_corners';
  if(/^TOTAL CARDS(?:\s+(?:HT|1H|1ST HALF|FIRST HALF|2H|2ND HALF|SECOND HALF))?$/.test(normalized)) return 'total_cards';
  return null;
}
function canonicalSelection(value){ const normalized=text(value).toLowerCase().replace(/\s+/g,'_'); const aliases={ '1':'home','2':'away','x':'draw','yes':'yes','no':'no','over':'over','under':'under','home':'home','away':'away','draw':'draw','none':'none','no_goal':'none' }; return aliases[normalized] || normalized || null; }
function canonicalPeriod(value){ const normalized=text(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim(); if(!normalized) return null; if(['1H','1ST HALF','FIRST HALF','FIRST','HT','HALF TIME'].includes(normalized)) return '1h'; if(['2H','2ND HALF','SECOND HALF','SECOND'].includes(normalized)) return '2h'; if(['LIVE','MATCH','FULL MATCH','FULL TIME','FT','IN PLAY','IN-PLAY'].includes(normalized)) return 'live'; return normalized.toLowerCase(); }
function inferredPeriodFromMarketLabel(value){ const normalized=text(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim(); if(!normalized)return null; if(/\b1H\b/.test(normalized)||/\b1ST\s+HALF\b/.test(normalized)||/\bFIRST\s+HALF\b/.test(normalized)||/\bHT\b/.test(normalized)||/\bHALF\s+TIME\b/.test(normalized))return'1h'; if(/\b2H\b/.test(normalized)||/\b2ND\s+HALF\b/.test(normalized)||/\bSECOND\s+HALF\b/.test(normalized))return'2h'; return null; }
function marketPeriod(market={}){ const explicit=market?.period ?? market?.scope ?? market?.segment ?? market?.timeframe; if(explicit!==undefined&&explicit!==null&&text(String(explicit))) return explicit; return inferredPeriodFromMarketLabel(market?.name||market?.market) || 'live'; }
function parseTimestamp(value){ if(value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))){ const numeric=Number(value),milliseconds=numeric<10_000_000_000?numeric*1000:numeric; return Number.isFinite(milliseconds)?milliseconds:NaN; } return Date.parse(value||''); }
function timestampCandidate(market={},payload={},row={}){ if(row.updatedAt!==undefined&&row.updatedAt!==null&&row.updatedAt!=='')return{source:'row',value:row.updatedAt}; if(row.timestamp!==undefined&&row.timestamp!==null&&row.timestamp!=='')return{source:'row',value:row.timestamp}; if(market.updatedAt!==undefined&&market.updatedAt!==null&&market.updatedAt!=='')return{source:'market',value:market.updatedAt}; if(market.timestamp!==undefined&&market.timestamp!==null&&market.timestamp!=='')return{source:'market',value:market.timestamp}; if(payload.updatedAt!==undefined&&payload.updatedAt!==null&&payload.updatedAt!=='')return{source:'payload',value:payload.updatedAt}; if(payload.timestamp!==undefined&&payload.timestamp!==null&&payload.timestamp!=='')return{source:'payload',value:payload.timestamp}; return{source:'missing',value:null}; }
function freshTimestamp(market={},payload={},nowMs=Date.now(),row={}){ const timestamp=row.updatedAt||row.timestamp||market.updatedAt||market.timestamp||payload.updatedAt||payload.timestamp||null,parsed=parseTimestamp(timestamp),ageMs=nowMs-parsed; return Number.isFinite(parsed)&&ageMs>=0&&ageMs<=MAX_LIVE_QUOTE_AGE_MS?new Date(parsed).toISOString():null; }
function quoteRows(market={}){ if(Array.isArray(market.odds))return market.odds; if(Array.isArray(market.selections))return market.selections; if(market.odds&&typeof market.odds==='object')return[market.odds]; return[]; }
function expandedRows(row={}){ const explicitSelection=row.selection??row.name??row.outcome??row.side; if(explicitSelection!==undefined&&explicitSelection!==null)return[row]; const rows=[]; for(const selection of OUTCOME_KEYS){ const odd=number(row[selection]); if(Number.isFinite(odd)&&odd>1)rows.push({...row,selection,decimalOdd:odd}); } return rows; }
function explicitLine(row={}){ return number(row.line ?? row.handicap ?? row.total ?? row.hdp ?? row.point); }
function selectionLine(value){ const match=text(value).match(/(?:over|under|home|away)?\s*([+-]?\d+(?:\.\d+)?)/i); return match?number(match[1]):null; }
function marketLabelLine(value){ const match=text(value).match(/\b([+-]?\d+(?:\.\d+)?)\b/); return match?number(match[1]):null; }
function normalizedSelection(value){ const raw=text(value),match=raw.match(/^\s*(over|under|home|away)\b/i); return match?canonicalSelection(match[1]):canonicalSelection(raw); }
function documentedTotalsMaxLine(row={},market={}){
  const max=number(row.max);
  if(max===null||canonicalMarket(market?.name||market?.market)!=='total_goals')return null;
  const selection=normalizedSelection(row.selection??row.name??row.outcome??row.side);
  return selection==='over'||selection==='under'?max:null;
}
function resolvedLine(row={},market={}){ const explicit=explicitLine(row); if(explicit!==null)return explicit; const documentedMax=documentedTotalsMaxLine(row,market); if(documentedMax!==null)return documentedMax; const fromSelection=selectionLine(row.selection??row.name??row.outcome??row.side); if(fromSelection!==null)return fromSelection; return marketLabelLine(market?.name||market?.market); }
function normalizeRow(row={},marketName,period,timestamp,bookmaker='Bet365',market={}){
  const decimalOdd=number(row.decimalOdd ?? row.odds ?? row.price ?? row.odd);
  const selection=normalizedSelection(row.selection ?? row.name ?? row.outcome ?? row.side);
  const line=resolvedLine(row,market);
  const normalizedPeriod=canonicalPeriod(row.period||period||'live'),sourceBookmaker=text(bookmaker),normalizedBookmaker=canonicalBookmaker(sourceBookmaker);
  if(!selection||!Number.isFinite(decimalOdd)||decimalOdd<=1||!timestamp||!normalizedBookmaker||!normalizedPeriod)return null;
  if(LINE_REQUIRED_MARKETS.has(marketName)&&line===null)return null;
  return{bookmaker:normalizedBookmaker,sourceBookmaker,market:marketName,period:normalizedPeriod,selection,line,timestamp,decimalOdd,sourceMarketLabel:text(market?.name||market?.market)||null};
}
function normalizeLiveQuotes(payload={},nowMs=Date.now()){
  const quotes=[];
  for(const[bookmaker,markets]of Object.entries(payload?.bookmakers||{})){
    if(!Array.isArray(markets))continue;
    for(const market of markets){
      const marketName=canonicalMarket(market?.name||market?.market); if(!marketName)continue;
      const period=marketPeriod(market);
      for(const row of quoteRows(market))for(const expanded of expandedRows(row)){
        const timestamp=freshTimestamp(market,payload,nowMs,expanded);
        const quote=normalizeRow(expanded,marketName,period,timestamp,bookmaker,market);
        if(quote)quotes.push(quote);
      }
    }
  }
  return quotes;
}
function normalizeBet365LiveQuotes(payload={},nowMs=Date.now()){ return normalizeLiveQuotes(payload,nowMs).filter(quote=>isBet365Bookmaker(quote.bookmaker)); }
function bet365MarketRows(payload={}){ const rows=[]; for(const[bookmaker,markets]of Object.entries(payload?.bookmakers||{}))if(isBet365Bookmaker(bookmaker)&&Array.isArray(markets))rows.push(...markets); return rows; }
function bet365PayloadDiagnostics(payload={},nowMs=Date.now()){
  const bookmakersReceived=Object.keys(payload?.bookmakers||{}),bet365Markets=bet365MarketRows(payload);
  let rowsRaw=0,rowsWithCanonicalMarket=0,rowsWithValidSelectionAndOdd=0,rowsFresh=0,rowsStaleDropped=0,timestampParseable=0,timestampUnparseable=0,timestampFuture=0,ageWithin60s=0,age60To900s=0,ageOver900s=0,youngestAgeSeconds=null,oldestAgeSeconds=null;
  const timestampSourceCounts={row:0,market:0,payload:0,missing:0},canonicalMarketsPresent=new Set(),selectionsPresent=new Set(),linesPresent=new Set(),periodsPresent=new Set();
  for(const market of bet365Markets){ const marketName=canonicalMarket(market?.name||market?.market),period=marketPeriod(market); for(const row of quoteRows(market))for(const expanded of expandedRows(row)){
    rowsRaw+=1;if(!marketName)continue;rowsWithCanonicalMarket+=1;
    const selection=normalizedSelection(expanded.selection??expanded.name??expanded.outcome??expanded.side),decimalOdd=number(expanded.decimalOdd??expanded.odds??expanded.price??expanded.odd);if(!selection||!Number.isFinite(decimalOdd)||decimalOdd<=1)continue;rowsWithValidSelectionAndOdd+=1;
    const candidate=timestampCandidate(market,payload,expanded);timestampSourceCounts[candidate.source]+=1;const parsed=parseTimestamp(candidate.value),ageMs=nowMs-parsed;
    if(candidate.source==='missing'||!Number.isFinite(parsed))timestampUnparseable+=1;else{timestampParseable+=1;if(ageMs<0)timestampFuture+=1;else{const ageSeconds=ageMs/1000;youngestAgeSeconds=youngestAgeSeconds===null?ageSeconds:Math.min(youngestAgeSeconds,ageSeconds);oldestAgeSeconds=oldestAgeSeconds===null?ageSeconds:Math.max(oldestAgeSeconds,ageSeconds);if(ageMs<=MAX_LIVE_QUOTE_AGE_MS)ageWithin60s+=1;else if(ageMs<=MAX_PICK_QUOTE_AGE_MS)age60To900s+=1;else ageOver900s+=1;}}
    const timestamp=freshTimestamp(market,payload,nowMs,expanded);if(!timestamp){rowsStaleDropped+=1;continue;}const line=resolvedLine(expanded,market);if(LINE_REQUIRED_MARKETS.has(marketName)&&line===null)continue;rowsFresh+=1;canonicalMarketsPresent.add(marketName);selectionsPresent.add(selection);if(line!==null)linesPresent.add(line);periodsPresent.add(canonicalPeriod(expanded.period||period));
  }}
  return{bookmakersReceivedCount:bookmakersReceived.length,bookmakersReceived,bet365MarketBlocksRaw:bet365Markets.length,bet365RowsRaw:rowsRaw,bet365RowsWithCanonicalMarket:rowsWithCanonicalMarket,bet365RowsWithValidSelectionAndOdd:rowsWithValidSelectionAndOdd,bet365RowsFresh:rowsFresh,bet365RowsStaleDropped:rowsStaleDropped,bet365RowsTimestampParseable:timestampParseable,bet365RowsTimestampUnparseable:timestampUnparseable,bet365RowsTimestampFuture:timestampFuture,bet365TimestampSourceCounts:timestampSourceCounts,bet365RowsAgeWithin60s:ageWithin60s,bet365RowsAge60To900s:age60To900s,bet365RowsAgeOver900s:ageOver900s,bet365YoungestAgeSeconds:youngestAgeSeconds,bet365OldestAgeSeconds:oldestAgeSeconds,canonicalMarketsPresent:[...canonicalMarketsPresent].sort(),selectionsPresent:[...selectionsPresent].sort(),linesPresent:[...linesPresent].sort((a,b)=>a-b),periodsPresent:[...periodsPresent].sort()};
}
function candidateMarket(candidate={}){ const aliases={total_goals_live:'total_goals',first_half_total_goals_live:'total_goals',btts_live:'btts',corners_live:'total_corners',cards_live:'total_cards',shots_live:'total_shots',asian_handicap_live:'asian_handicap'}; return aliases[candidate.market]||candidate.market||null; }
function candidatePeriod(candidate={}){ const explicit=canonicalPeriod(candidate?.period);if(explicit)return explicit;const market=text(candidate?.market).toLowerCase();if(market==='first_half_total_goals_live')return'1h';if(market.endsWith('_live')||market==='next_goal'||market==='team_to_score')return'live';return null; }
function verifyBet365LiveCandidate(candidate={},quotes=[]){
  const market=candidateMarket(candidate),selection=canonicalSelection(candidate.selection),requestedLine=number(candidate.line),requestedPeriod=candidatePeriod(candidate);
  if(LINE_REQUIRED_MARKETS.has(market)&&requestedLine===null)return{verified:false,status:'BET365_LIVE_EXACT_LINE_REQUIRED',quote:null};
  const matches=quotes.filter(quote=>isBet365Bookmaker(quote.bookmaker)&&quote.market===market&&quote.selection===selection&&(requestedLine===null||quote.line===requestedLine)&&(!requestedPeriod||quote.period===requestedPeriod));
  if(!matches.length)return{verified:false,status:'BET365_LIVE_QUOTE_MISSING',quote:null};
  const quote=matches.sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)||bet365FeedPriority(b)-bet365FeedPriority(a))[0];
  return{verified:true,status:'BET365_LIVE_QUOTE_VERIFIED',quote,humanReviewRequired:true};
}

module.exports={MAX_LIVE_QUOTE_AGE_MS,MARKET_ALIASES,OUTCOME_KEYS,LINE_REQUIRED_MARKETS,canonicalBookmaker,isBet365Bookmaker,bet365FeedPriority,canonicalMarket,canonicalSelection,canonicalPeriod,inferredPeriodFromMarketLabel,marketPeriod,parseTimestamp,freshTimestamp,quoteRows,expandedRows,explicitLine,selectionLine,marketLabelLine,normalizedSelection,documentedTotalsMaxLine,resolvedLine,normalizeRow,normalizeLiveQuotes,normalizeBet365LiveQuotes,bet365MarketRows,bet365PayloadDiagnostics,candidateMarket,candidatePeriod,verifyBet365LiveCandidate};
