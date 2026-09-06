const fullMarketNormalizer=require('../ingestion/bet365-market-normalizer.js');
const taxonomy=require('../ingestion/prematch-market-taxonomy.js');

const MAX_QUOTE_AGE_MS=15*60*1000;
const MAX_COVERAGE_ROWS=200;
const MAX_OPPORTUNITIES=100;
const INDEPENDENT_PENDING_BLOCKER='SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED';
// 2026-09-05 (CTO P0): asian_handicap/european_handicap now have real independent settlement math
// (settlementProfileFromGrid in sporting-probability-model.js) once their raw Bet365 selection is
// resolved to home/away/draw, so they are no longer permanently unsupported here. Unlike
// total_goals/team_total_goals, Asian handicaps legitimately use whole, half AND quarter lines
// (e.g. -0.25), so they are gated on any real finite line, not halfLine()'s half-line-only check.
// 2026-09-05 (#1353 follow-through): total_corners now has a dedicated independent model fed only
// by real API-Football Corner Kicks history already joined into sportingAnalysis. This admission
// gate merely allows those exact full-match half-line markets to reach that model; it does not
// derive probability from Bet365 or relax any EV/edge/human-review safeguard.
const INDEPENDENT_VALUE_FAMILIES=Object.freeze(new Set(['match_winner','double_chance','draw_no_bet','total_goals','btts','team_total_goals','first_team_to_score','last_team_to_score','odd_even_goals','clean_sheet','win_to_nil','asian_handicap','european_handicap','total_corners']));
const HANDICAP_FAMILIES=Object.freeze(new Set(['asian_handicap','european_handicap']));

function clean(value){return String(value??'').trim();}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function mean(values){return values.reduce((sum,value)=>sum+value,0)/(values.length||1);}
function stddev(values){const average=mean(values);return Math.sqrt(mean(values.map(value=>(value-average)**2)));}
function probabilityMass(value={}){return taxonomy.canonicalMarketFamily(value.family||value.market)==='double_chance'?2:1;}
function halfLine(value){const line=Number(value);return Number.isFinite(line)&&Math.abs(line*2-Math.round(line*2))<1e-9&&Math.abs(Math.round(line*2)%2)===1;}
function independentValueSupported(value={}){const dimensions=taxonomy.marketDimensions(value);if(dimensions.period!=='full_match'||!INDEPENDENT_VALUE_FAMILIES.has(dimensions.family))return false;if(['total_goals','team_total_goals','total_corners'].includes(dimensions.family)&&!halfLine(dimensions.line))return false;if(HANDICAP_FAMILIES.has(dimensions.family)&&!Number.isFinite(dimensions.line))return false;return true;}
function freshTimestamp(market={},payload={},nowMs=Date.now()){
  const timestamp=market.updatedAt||market.timestamp||payload.updatedAt||null,ageMs=nowMs-Date.parse(timestamp||'');
  return Number.isFinite(ageMs)&&ageMs>=0&&ageMs<=MAX_QUOTE_AGE_MS?timestamp:null;
}
function normalizeBookmakerMarkets(bookmaker,markets=[],payload={},nowMs=Date.now()){
  const fresh=(Array.isArray(markets)?markets:[]).flatMap(market=>{const timestamp=freshTimestamp(market,payload,nowMs);return timestamp?[{...market,updatedAt:timestamp,timestamp}]:[];});
  const context={homeTeam:clean(payload.home||payload.homeTeam),awayTeam:clean(payload.away||payload.awayTeam)};
  return fullMarketNormalizer.normalizeBet365MarketRows(fresh,{bookmaker:clean(bookmaker),timestamp:payload.updatedAt||null,context}).filter(taxonomy.analyzedMarketQuote);
}
function normalizePayloadAllMarkets(payload={},nowMs=Date.now()){return Object.entries(payload?.bookmakers||{}).flatMap(([bookmaker,markets])=>normalizeBookmakerMarkets(bookmaker,markets,payload,nowMs));}
function requiredSelections(quote={}){return taxonomy.requiredSelectionsForMarket(quote);}
function completeBookmakers(odds=[],identityQuote={}){
  const required=requiredSelections(identityQuote);if(!required)return new Map();
  const identity=taxonomy.marketIdentity(identityQuote),groups=new Map();
  for(const quote of odds){if(taxonomy.marketIdentity(quote)!==identity)continue;const bookmaker=clean(quote.bookmaker).toLowerCase();if(!bookmaker)continue;if(!groups.has(bookmaker))groups.set(bookmaker,new Map());const existing=groups.get(bookmaker).get(clean(quote.selection));if(!existing||Number(quote.decimalOdd)>Number(existing.decimalOdd))groups.get(bookmaker).set(clean(quote.selection),quote);}
  return new Map([...groups.entries()].filter(([,quotes])=>required.every(selection=>quotes.has(selection))));
}
function coverageRows(events=[]){
  const groups=new Map();
  for(const event of Array.isArray(events)?events:[]){const eventSeen=new Set();for(const quote of Array.isArray(event?.odds)?event.odds:[]){if(!taxonomy.analyzedMarketQuote(quote))continue;const identity=taxonomy.marketIdentity(quote);if(!groups.has(identity))groups.set(identity,{identity,...taxonomy.marketDimensions(quote),events:0,quotes:0,bookmakers:new Set(),autoEligible:taxonomy.autoEligibleMarketQuote(quote)});const row=groups.get(identity);row.quotes++;row.bookmakers.add(clean(quote.bookmaker));eventSeen.add(identity);}for(const identity of eventSeen)groups.get(identity).events++;}
  return[...groups.values()].map(row=>({...row,bookmakers:[...row.bookmakers].filter(Boolean).sort(),bookmakerCount:row.bookmakers.size})).sort((a,b)=>b.events-a.events||b.quotes-a.quotes||a.identity.localeCompare(b.identity)).slice(0,MAX_COVERAGE_ROWS);
}
function exactConsensusCoverage(events=[]){
  const byFamily={};let autoEligibleIdentities=0,identitiesWithBet365=0,identitiesWithThreeCompleteBookmakers=0,identitiesMissingTwoPeers=0;
  for(const event of Array.isArray(events)?events:[]){const identities=new Map();for(const quote of Array.isArray(event?.odds)?event.odds:[])if(taxonomy.autoEligibleMarketQuote(quote))identities.set(taxonomy.marketIdentity(quote),quote);for(const quote of identities.values()){const family=taxonomy.canonicalMarketFamily(quote.family||quote.market),books=completeBookmakers(event.odds,quote),hasBet365=books.has('bet365'),ready=hasBet365&&books.size>=3;autoEligibleIdentities++;if(hasBet365)identitiesWithBet365++;if(ready)identitiesWithThreeCompleteBookmakers++;else identitiesMissingTwoPeers++;if(!byFamily[family])byFamily[family]={identities:0,withBet365:0,withThreeCompleteBookmakers:0,missingTwoPeers:0};byFamily[family].identities++;if(hasBet365)byFamily[family].withBet365++;if(ready)byFamily[family].withThreeCompleteBookmakers++;else byFamily[family].missingTwoPeers++;}}
  return{autoEligibleIdentities,identitiesWithBet365,identitiesWithThreeCompleteBookmakers,identitiesMissingTwoPeers,byFamily,exactMarketIdentityRequired:true};
}
function canonicalPipelineMarket(item={}){const dimensions=taxonomy.marketDimensions(item);if(dimensions.family==='total_goals'&&dimensions.period==='full_match'&&dimensions.line===2.5)return'total_goals_over_2_5';if(dimensions.family==='btts'&&dimensions.period==='full_match')return'both_teams_to_score';return dimensions.family;}
function noVigProbabilities(quotes=new Map(),required=[],mass=1){const implied=required.map(selection=>1/Number(quotes.get(selection)?.decimalOdd)),overround=implied.reduce((sum,value)=>sum+value,0);if(!Number.isFinite(overround)||overround<=0||implied.some(value=>!Number.isFinite(value)||value<=0))return null;return Object.fromEntries(required.map((selection,index)=>[selection,Math.min(1,implied[index]/overround*mass)]));}
function consensusOpportunities(events=[]){
  const output=[];
  for(const event of Array.isArray(events)?events:[]){
    const identities=new Map();for(const quote of Array.isArray(event?.odds)?event.odds:[])if(taxonomy.autoEligibleMarketQuote(quote))identities.set(taxonomy.marketIdentity(quote),quote);
    for(const identityQuote of identities.values()){
      const required=requiredSelections(identityQuote),books=completeBookmakers(event.odds,identityQuote);if(!required||!books.has('bet365')||books.size<3)continue;
      const noVigByBook=[],mass=probabilityMass(identityQuote);
      for(const [bookmaker,quotes] of books){const probabilities=noVigProbabilities(quotes,required,mass);if(probabilities)noVigByBook.push({bookmaker,quotes,probabilities});}
      if(noVigByBook.length<3)continue;
      for(const selection of required){
        const probabilities=noVigByBook.map(book=>book.probabilities[selection]),modelProbability=mean(probabilities),dispersion=stddev(probabilities),range=Math.max(...probabilities)-Math.min(...probabilities),quotes=noVigByBook.map(book=>book.quotes.get(selection)),bet365=quotes.find(quote=>clean(quote.bookmaker).toLowerCase()==='bet365'),best=quotes.reduce((current,quote)=>Number(quote.decimalOdd)>Number(current.decimalOdd)?quote:current,quotes[0]);if(!bet365||!best)continue;
        const bet365Odd=Number(bet365.decimalOdd),expectedValue=modelProbability*bet365Odd-1,impliedProbability=1/bet365Odd,edge=modelProbability-impliedProbability,oldestAgeMs=Math.max(...quotes.map(quote=>Math.max(0,Date.now()-Date.parse(quote.timestamp||''))).filter(Number.isFinite),0),freshnessPenalty=Math.min(25,(oldestAgeMs/MAX_QUOTE_AGE_MS)*25),stabilityPenalty=Math.min(35,dispersion*300+range*100),dataQuality=Math.max(0,Math.min(100,55+noVigByBook.length*8-freshnessPenalty-stabilityPenalty)),confidence=Math.max(0,Math.min(100,dataQuality-dispersion*150)),risk=Math.max(0,Math.min(100,100-confidence+dispersion*100+Math.max(0,-expectedValue*100))),availableOdds=quotes.map(quote=>({bookmaker:clean(quote.bookmaker),decimalOdd:round(quote.decimalOdd,3),quoteTimestamp:quote.timestamp||null,noVigProbabilityPct:round(noVigByBook.find(book=>book.bookmaker===clean(quote.bookmaker).toLowerCase())?.probabilities?.[selection]*100,3),period:quote.period||'full_match',line:Number.isFinite(Number(quote.line))?Number(quote.line):null,team:quote.team||null,player:quote.player||null}));
        output.push({valueLane:'CONSENSUS',marketDepth:'BET365_PLUS_PEERS',eventId:clean(event.id),competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),...taxonomy.marketDimensions(identityQuote),market:canonicalPipelineMarket(identityQuote),marketIdentity:taxonomy.displayMarketIdentity(identityQuote),selection,bet365Odd:round(bet365Odd,3),bestOdd:round(best.decimalOdd,3),bestBookmaker:clean(best.bookmaker),modelProbability:round(modelProbability,5),impliedProbability:round(impliedProbability,5),edge:round(edge,5),expectedValue:round(expectedValue,5),dispersionPct:round(dispersion*100,3),rangePct:round(range*100,3),confidence:round(confidence,2),dataQuality:round(dataQuality,2),risk:round(risk,2),bookmakers:noVigByBook.map(book=>book.bookmaker).sort(),availableOdds,quoteTimestamp:bet365.timestamp||null,probabilityMass:mass});
      }
    }
  }
  return output.sort((a,b)=>b.expectedValue-a.expectedValue||b.edge-a.edge||a.startsAt.localeCompare(b.startsAt)).slice(0,MAX_OPPORTUNITIES);
}
function independentBet365Opportunities(events=[]){
  const output=[];
  for(const event of Array.isArray(events)?events:[]){
    const identities=new Map();for(const quote of Array.isArray(event?.odds)?event.odds:[])if(taxonomy.autoEligibleMarketQuote(quote)&&independentValueSupported(quote))identities.set(taxonomy.marketIdentity(quote),quote);
    for(const identityQuote of identities.values()){
      const required=requiredSelections(identityQuote),books=completeBookmakers(event.odds,identityQuote);if(!required||!books.has('bet365')||books.size>=3)continue;
      const bet365Quotes=books.get('bet365'),mass=probabilityMass(identityQuote),anchor=noVigProbabilities(bet365Quotes,required,mass);if(!anchor)continue;
      for(const selection of required){const bet365=bet365Quotes.get(selection),bet365Odd=Number(bet365?.decimalOdd);if(!bet365||!Number.isFinite(bet365Odd)||bet365Odd<=1)continue;const availableOdds=[...books.values()].map(quotes=>quotes.get(selection)).filter(Boolean).map(quote=>({bookmaker:clean(quote.bookmaker),decimalOdd:round(quote.decimalOdd,3),quoteTimestamp:quote.timestamp||null,noVigProbabilityPct:clean(quote.bookmaker).toLowerCase()==='bet365'?round(anchor[selection]*100,3):null,period:quote.period||'full_match',line:Number.isFinite(Number(quote.line))?Number(quote.line):null,team:quote.team||null,player:quote.player||null}));output.push({valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',eventId:clean(event.id),competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),...taxonomy.marketDimensions(identityQuote),market:canonicalPipelineMarket(identityQuote),marketIdentity:taxonomy.displayMarketIdentity(identityQuote),selection,bet365Odd:round(bet365Odd,3),bestOdd:round(Math.max(...availableOdds.map(item=>item.decimalOdd)),3),bestBookmaker:availableOdds.reduce((best,item)=>item.decimalOdd>best.decimalOdd?item:best,availableOdds[0]).bookmaker,modelProbability:round(anchor[selection],5),impliedProbability:round(1/bet365Odd,5),edge:0,expectedValue:0,dispersionPct:null,rangePct:null,confidence:35,dataQuality:50,risk:75,bookmakers:[...books.keys()].sort(),availableOdds,quoteTimestamp:bet365.timestamp||null,probabilityMass:mass,provisionalBlocker:INDEPENDENT_PENDING_BLOCKER});}
    }
  }
  return output.slice(0,MAX_OPPORTUNITIES);
}
function pipelineOpportunities(analysis={}){
  return(Array.isArray(analysis?.opportunities)?analysis.opportunities:[]).map(item=>{
    const independent=item.valueLane==='BET365_INDEPENDENT',positive=!independent&&item.expectedValue>0&&item.edge>0,blockers=independent?[INDEPENDENT_PENDING_BLOCKER]:positive?[]:[item.expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,item.edge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean),mode=independent?'bet365_independent_pending_v1':'market_consensus_v1';
    return{opportunityId:`COMPLETE-${item.eventId}-${item.marketIdentity}-${item.selection}-${item.valueLane||'CONSENSUS'}`.replace(/[^A-Za-z0-9_-]+/g,'-'),eventId:item.eventId,sport:'football',competition:item.competition,startTime:item.startsAt,kickoff:item.startsAt,homeTeam:item.homeTeam,awayTeam:item.awayTeam,market:item.market,family:item.family,period:item.period,line:item.line,team:item.team,player:item.player,selection:item.selection,odd:item.bet365Odd,entryOdd:item.bet365Odd,currentOdd:item.bet365Odd,bookmaker:'Bet365',provider:'Bet365',quoteTimestamp:item.quoteTimestamp,status:'PRE_MATCH',quoteStatus:'VERIFICADA',valueLane:item.valueLane||'CONSENSUS',marketDepth:item.marketDepth||'BET365_PLUS_PEERS',radarState:positive?'ANALYZE':'BLOCKED',ruleStatus:positive?'PASSED':'BLOCKED',modelProbabilityPct:round(item.modelProbability*100,2),fairOdd:item.modelProbability>0?round(1/item.modelProbability,3):null,expectedValue:round(item.expectedValue*100,2),expectedEdge:round(item.edge*100,2),confidence:item.confidence,dataQuality:item.dataQuality,risk:item.risk,reasonCodes:blockers,blockedReasons:blockers,availableOdds:item.availableOdds,bet365Reference:{eventId:item.eventId,bookmaker:'Bet365',market:item.market,family:item.family,period:item.period,line:item.line,team:item.team,player:item.player,selection:item.selection,decimalOdd:item.bet365Odd,quoteTimestamp:item.quoteTimestamp,source:independent?'bet365_independent_exact_identity':'complete_market_exact_identity'},consensusTrace:{model:independent?'bet365-no-vig-anchor-v1':'market-consensus-v2-exact-identity',valueLane:item.valueLane||'CONSENSUS',marketDepth:item.marketDepth||'BET365_PLUS_PEERS',marketIdentity:item.marketIdentity,minValidBookmakers:independent?1:3,validBookmakers:item.bookmakers.length,bookmakers:item.bookmakers,consensusProbabilityPct:round(item.modelProbability*100,2),dispersionPct:item.dispersionPct,rangePct:item.rangePct,requiredSelections:requiredSelections(item),probabilityMass:item.probabilityMass},metricsSource:{odds:'provider',modelProbabilityPct:independent?'bet365_no_vig_anchor_pending_sporting_model':'market_consensus_no_vig',fairOdd:independent?'pending_independent_sporting_model':'market_consensus_no_vig',expectedValue:independent?'pending_independent_sporting_model':'observable_market_consensus',expectedEdge:independent?'pending_independent_sporting_model':'observable_market_consensus',confidence:independent?'pending_independent_sporting_model':'observable_consensus_stability',dataQuality:independent?'bet365_market_completeness':'observable_bookmaker_depth_freshness_stability',risk:independent?'single_bookmaker_pending_sporting_model':'observable_consensus_stability_value',mode}};
  });
}
function summarizeMarketAnalysis(events=[]){
  const rows=Array.isArray(events)?events:[],coverage=coverageRows(rows),exactCoverage=exactConsensusCoverage(rows),consensus=consensusOpportunities(rows),independent=independentBet365Opportunities(rows),opportunities=[...consensus,...independent].slice(0,MAX_OPPORTUNITIES),families={};for(const row of coverage){if(!families[row.family])families[row.family]={events:0,quotes:0,identities:0};families[row.family].events+=row.events;families[row.family].quotes+=row.quotes;families[row.family].identities++;}
  return{version:'betpro-comprehensive-prematch-market-analysis-v4',eventsAnalyzed:rows.length,quotesAnalyzed:rows.reduce((sum,event)=>sum+(Array.isArray(event?.odds)?event.odds.length:0),0),families,coverage,exactConsensusCoverage:exactCoverage,opportunities,consensusOpportunities:consensus.length,independentBet365Candidates:independent.length,positiveValueOpportunities:consensus.filter(item=>item.expectedValue>0&&item.edge>0).length,analyzedFamilies:[...taxonomy.ANALYZED_PREMATCH_MARKET_FAMILIES],autoEligibleFamilies:[...taxonomy.AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES],independentValueFamilies:[...INDEPENDENT_VALUE_FAMILIES],safety:{exactPeriod:true,exactLine:true,exactTeam:true,exactPlayer:true,bet365RequiredForPick:true,consensusLaneRequiresThreeCompleteBookmakers:true,independentLaneRequiresConservativeSportingLowerBound:true,independentLanePrivateHumanReviewOnly:true,independentTotalCornersEnabledFromRealHistoricalStatistics:true,independentCardsDisabled:true,exploratoryMarketsNotAutoPublished:true,doubleChanceProbabilityMass:2}};
}
function mergeMarketAnalysisEvents(existing=[],incoming=[]){
  const map=new Map();
  for(const event of [...(Array.isArray(existing)?existing:[]),...(Array.isArray(incoming)?incoming:[])]){const key=clean(event?.id)||[clean(event?.homeTeam),clean(event?.awayTeam),clean(event?.startsAt)].join('|');if(!key)continue;const current=map.get(key)||{...event,odds:[]},odds=new Map();for(const quote of [...(Array.isArray(current.odds)?current.odds:[]),...(Array.isArray(event?.odds)?event.odds:[])]){const identity=[clean(quote.bookmaker).toLowerCase(),taxonomy.marketIdentity(quote),clean(quote.selection)].join('|');if(identity)odds.set(identity,quote);}map.set(key,{...current,...event,odds:[...odds.values()]});}
  return[...map.values()];
}

module.exports={MAX_QUOTE_AGE_MS,MAX_COVERAGE_ROWS,MAX_OPPORTUNITIES,INDEPENDENT_PENDING_BLOCKER,INDEPENDENT_VALUE_FAMILIES,probabilityMass,halfLine,independentValueSupported,normalizeBookmakerMarkets,normalizePayloadAllMarkets,completeBookmakers,coverageRows,exactConsensusCoverage,canonicalPipelineMarket,noVigProbabilities,consensusOpportunities,independentBet365Opportunities,pipelineOpportunities,summarizeMarketAnalysis,mergeMarketAnalysisEvents};
