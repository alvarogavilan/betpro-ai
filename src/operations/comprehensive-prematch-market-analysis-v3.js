const base=require('./comprehensive-prematch-market-analysis-v2.js');
const taxonomy=require('../ingestion/prematch-market-taxonomy.js');

const RICH_INDEPENDENT_FAMILIES=Object.freeze(new Set(['team_corners','team_cards','total_shots','shots_on_target','team_shots','team_shots_on_target']));
function clean(value){return String(value??'').trim();}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function richIndependentSupported(value={}){const d=taxonomy.marketDimensions(value);return d.period==='full_match'&&RICH_INDEPENDENT_FAMILIES.has(d.family)&&base.halfLine(d.line);}
function independentValueSupported(value={}){return richIndependentSupported(value)||base.independentValueSupported(value);}
function key(item={}){return`${item.eventId}|${item.marketIdentity}|${item.selection}|${item.valueLane}`;}
function richIndependentOpportunities(events=[]){
  const output=[];
  for(const event of Array.isArray(events)?events:[]){
    const identities=new Map();
    for(const quote of Array.isArray(event?.odds)?event.odds:[]){
      if(!taxonomy.autoEligibleMarketQuote(quote)||!richIndependentSupported(quote))continue;
      identities.set(taxonomy.marketIdentity(quote),quote);
    }
    for(const identityQuote of identities.values()){
      const required=taxonomy.requiredSelectionsForMarket(identityQuote),books=base.completeBookmakers(event.odds,identityQuote);
      if(!required||!books.has('bet365')||books.size>=3)continue;
      const bet365Quotes=books.get('bet365'),mass=base.probabilityMass(identityQuote),anchor=base.noVigProbabilities(bet365Quotes,required,mass);if(!anchor)continue;
      for(const selection of required){
        const bet365=bet365Quotes.get(selection),bet365Odd=Number(bet365?.decimalOdd);if(!bet365||!Number.isFinite(bet365Odd)||bet365Odd<=1)continue;
        const availableOdds=[...books.values()].map(quotes=>quotes.get(selection)).filter(Boolean).map(quote=>({bookmaker:clean(quote.bookmaker),decimalOdd:round(quote.decimalOdd,3),quoteTimestamp:quote.timestamp||null,noVigProbabilityPct:clean(quote.bookmaker).toLowerCase()==='bet365'?round(anchor[selection]*100,3):null,period:quote.period||'full_match',line:Number.isFinite(Number(quote.line))?Number(quote.line):null,team:quote.team||null,player:quote.player||null}));
        const dimensions=taxonomy.marketDimensions(identityQuote);
        output.push({valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',eventId:clean(event.id),competition:clean(event.competition),startsAt:event.startsAt,homeTeam:clean(event.homeTeam),awayTeam:clean(event.awayTeam),...dimensions,market:base.canonicalPipelineMarket(identityQuote),marketIdentity:taxonomy.displayMarketIdentity(identityQuote),selection,bet365Odd:round(bet365Odd,3),bestOdd:round(Math.max(...availableOdds.map(item=>item.decimalOdd)),3),bestBookmaker:availableOdds.reduce((best,item)=>item.decimalOdd>best.decimalOdd?item:best,availableOdds[0]).bookmaker,modelProbability:round(anchor[selection],5),impliedProbability:round(1/bet365Odd,5),edge:0,expectedValue:0,dispersionPct:null,rangePct:null,confidence:35,dataQuality:50,risk:75,bookmakers:[...books.keys()].sort(),availableOdds,quoteTimestamp:bet365.timestamp||null,probabilityMass:mass,provisionalBlocker:base.INDEPENDENT_PENDING_BLOCKER});
      }
    }
  }
  return output.slice(0,base.MAX_OPPORTUNITIES);
}
function independentBet365Opportunities(events=[]){const merged=[...base.independentBet365Opportunities(events),...richIndependentOpportunities(events)],seen=new Set();return merged.filter(item=>{const k=key(item);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,base.MAX_OPPORTUNITIES);}
function summarizeMarketAnalysis(events=[]){
  const original=base.summarizeMarketAnalysis(events),extraCandidates=richIndependentOpportunities(events),seen=new Set(original.opportunities.map(key)),extra=extraCandidates.filter(item=>!seen.has(key(item))),opportunities=[...original.opportunities,...extra].slice(0,base.MAX_OPPORTUNITIES);
  return{...original,version:'betpro-comprehensive-prematch-market-analysis-v6',opportunities,independentBet365Candidates:(original.independentBet365Candidates||0)+extra.length,independentValueFamilies:[...new Set([...(original.independentValueFamilies||[]),...RICH_INDEPENDENT_FAMILIES])],safety:{...(original.safety||{}),teamCornersAndCardsIndependentEnabled:true,shotsIndependentDiscoveryEnabled:true,shotsPublicationStillRequiresCalibration:true,exactTeamMarketIdentityRequired:true}};
}
module.exports={...base,RICH_INDEPENDENT_FAMILIES,richIndependentSupported,independentValueSupported,richIndependentOpportunities,independentBet365Opportunities,summarizeMarketAnalysis};