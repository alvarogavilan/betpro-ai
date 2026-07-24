const fullMarketNormalizer=require('../ingestion/bet365-market-normalizer.js');
const taxonomy=require('../ingestion/prematch-market-taxonomy.js');

const MAX_QUOTE_AGE_MS=15*60*1000;
const MAX_COVERAGE_ROWS=200;
const MAX_OPPORTUNITIES=100;

function clean(value){return String(value??'').trim();}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function freshTimestamp(market={},payload={},nowMs=Date.now()){
  const timestamp=market.updatedAt||market.timestamp||payload.updatedAt||null;
  const ageMs=nowMs-Date.parse(timestamp||'');
  return Number.isFinite(ageMs)&&ageMs>=0&&ageMs<=MAX_QUOTE_AGE_MS?timestamp:null;
}
function normalizeBookmakerMarkets(bookmaker,markets=[],payload={},nowMs=Date.now()){
  const fresh=(Array.isArray(markets)?markets:[]).flatMap(market=>{const timestamp=freshTimestamp(market,payload,nowMs);return timestamp?[{...market,updatedAt:timestamp,timestamp}]:[];});
  return fullMarketNormalizer.normalizeBet365MarketRows(fresh,{bookmaker:clean(bookmaker),timestamp:payload.updatedAt||null}).filter(taxonomy.analyzedMarketQuote);
}
function normalizePayloadAllMarkets(payload={},nowMs=Date.now()){
  return Object.entries(payload?.bookmakers||{}).flatMap(([bookmaker,markets])=>normalizeBookmakerMarkets(bookmaker,markets,payload,nowMs));
}
function requiredSelections(quote={}){return taxonomy.requiredSelectionsForMarket(quote);}
function completeBookmakers(odds=[],identityQuote={}){
  const required=requiredSelections(identityQuote);if(!required)return new Map();
  const identity=taxonomy.marketIdentity(identityQuote),groups=new Map();
  for(const quote of odds){if(taxonomy.marketIdentity(quote)!==identity)continue;const book=clean(quote.bookmaker).toLowerCase();if(!book)continue;if(!groups.has(book))groups.set(book,new Map());const existing=groups.get(book).get(clean(quote.selection));if(!existing||Number(quote.decimalOdd)>Number(existing.decimalOdd))groups.get(book).set(clean(quote.selection),quote);}
  return new Map([...groups.entries()].filter(([,quotes])=>required.every(selection=>quotes.has(selection))));
}
function coverageRows(events=[]){
  const groups=new Map();
  for(const event of Array.isArray(events)?events:[]){
    const eventSeen=new Set();
    for(const quote of Array.isArray(event?.odds)?event.odds:[]){
      if(!taxonomy.analyzedMarketQuote(quote))continue;
      const identity=taxonomy.marketIdentity(quote),key=identity;
      if(!groups.has(key))groups.set(key,{identity,...taxonomy.marketDimensions(quote),events:0,quotes:0,bookmakers:new Set(),autoEligible:taxonomy.autoEligibleMarketQuote(quote)});
      const row=groups.get(key);row.quotes++;row.bookmakers.add(clean(quote.bookmaker));eventSeen.add(key);
    }
    for(const key of eventSeen)groups.get(key).events++;
  }
  return[...groups.values()].map(row=>({...row,bookmakers:[...row.bookmakers].filter(Boolean).sort(),bookmakerCount:row.bookmakers.size})).sort((a,b)=>b.events-a.events||b.quotes-a.quotes||a.identity.localeCompare(b.identity)).slice(0,MAX_COVERAGE_ROWS);
}
function consensusOpportunities(events=[]){
  const output=[];
  for(const event of Array.isArray(events)?events:[]){
    const identities=new Map();
    for(const quote of Array.isArray(event?.odds)?event.odds:[])if(taxonomy.autoEligibleMarketQuote(quote))identities.set(taxonomy.marketIdentity(quote),quote);
    for(const identityQuote of identities.values()){
      const required=requiredSelections(identityQuote),books=completeBookmakers(event.odds,identityQuote);
      if(!required||!books.has('bet365')||books.size<3)continue;
      const noVigByBook=[];
      for(const [bookmaker,quotes] of books){const implied=required.map(selection=>1/Number(quotes.get(selection).decimalOdd)),overround=implied.reduce((sum,value)=>sum+value,0);if(!Number.isFinite(overround)||overround<=0)continue;noVigByBook.push({bookmaker,quotes,probabilities:Object.fromEntries(required.map((selection,index)=>[selection,implied[index]/overround]))});}
      if(noVigByBook.length<3)continue;
      for(const selection of required){
        const probabilities=noVigByBook.map(book=>book.probabilities[selection]),modelProbability=probabilities.reduce((sum,value)=>sum+value,0)/probabilities.length;
        const quotes=noVigByBook.map(book=>book.quotes.get(selection)),bet365=quotes.find(quote=>clean(quote.bookmaker).toLowerCase()==='bet365'),best=quotes.reduce((current,quote)=>Number(quote.decimalOdd)>Number(current.decimalOdd)?quote:current,quotes[0]);
        if(!bet365||!best)continue;
        const bet365Odd=Number(bet365.decimalOdd),expectedValue=modelProbability*bet365Odd-1,impliedProbability=1/bet365Odd,edge=modelProbability-impliedProbability;
        output.push({eventId:clean(event.id),competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),...taxonomy.marketDimensions(identityQuote),marketIdentity:taxonomy.displayMarketIdentity(identityQuote),selection,bet365Odd:round(bet365Odd,3),bestOdd:round(best.decimalOdd,3),bestBookmaker:clean(best.bookmaker),modelProbability:round(modelProbability,5),impliedProbability:round(impliedProbability,5),edge:round(edge,5),expectedValue:round(expectedValue,5),bookmakers:noVigByBook.map(book=>book.bookmaker).sort(),quoteTimestamp:bet365.timestamp||null});
      }
    }
  }
  return output.sort((a,b)=>b.expectedValue-a.expectedValue||b.edge-a.edge||a.startsAt.localeCompare(b.startsAt)).slice(0,MAX_OPPORTUNITIES);
}
function summarizeMarketAnalysis(events=[]){
  const rows=Array.isArray(events)?events:[],coverage=coverageRows(rows),opportunities=consensusOpportunities(rows);
  const families={};for(const row of coverage){if(!families[row.family])families[row.family]={events:0,quotes:0,identities:0};families[row.family].events+=row.events;families[row.family].quotes+=row.quotes;families[row.family].identities++;}
  return{version:'betpro-comprehensive-prematch-market-analysis-v1',eventsAnalyzed:rows.length,quotesAnalyzed:rows.reduce((sum,event)=>sum+(Array.isArray(event?.odds)?event.odds.length:0),0),families,coverage,opportunities,positiveValueOpportunities:opportunities.filter(item=>item.expectedValue>0&&item.edge>0).length,analyzedFamilies:[...taxonomy.ANALYZED_PREMATCH_MARKET_FAMILIES],autoEligibleFamilies:[...taxonomy.AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES],safety:{exactPeriod:true,exactLine:true,exactTeam:true,exactPlayer:true,bet365RequiredForPick:true,threeCompleteBookmakersRequired:true,exploratoryMarketsNotAutoPublished:true}};
}
function mergeMarketAnalysisEvents(existing=[],incoming=[]){
  const map=new Map();
  for(const event of [...(Array.isArray(existing)?existing:[]),...(Array.isArray(incoming)?incoming:[])]){
    const key=clean(event?.id)||[clean(event?.homeTeam),clean(event?.awayTeam),clean(event?.startsAt)].join('|');if(!key)continue;
    const current=map.get(key)||{...event,odds:[]},odds=new Map();
    for(const quote of [...(Array.isArray(current.odds)?current.odds:[]),...(Array.isArray(event?.odds)?event.odds:[])]){const identity=[clean(quote.bookmaker).toLowerCase(),taxonomy.marketIdentity(quote),clean(quote.selection)].join('|');if(identity)odds.set(identity,quote);}
    map.set(key,{...current,...event,odds:[...odds.values()]});
  }
  return[...map.values()];
}

module.exports={MAX_QUOTE_AGE_MS,MAX_COVERAGE_ROWS,MAX_OPPORTUNITIES,normalizeBookmakerMarkets,normalizePayloadAllMarkets,completeBookmakers,coverageRows,consensusOpportunities,summarizeMarketAnalysis,mergeMarketAnalysisEvents};
