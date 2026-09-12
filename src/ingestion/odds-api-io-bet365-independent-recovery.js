const fullMarketNormalizer=require('./bet365-market-normalizer.js');
const taxonomy=require('./prematch-market-taxonomy.js');

const INSTALL_MARK=Symbol.for('betpro.oddsApiIoBet365IndependentRecoveryInstalled');
const MAX_MULTI_EVENT_IDS=10;
const MAX_QUOTE_AGE_MS=15*60*1000;
function clean(value){return String(value??'').trim();}
function recoverable(feed={}){
  if(Array.isArray(feed?.events)&&feed.events.length)return false;
  const d=feed?.discovery||{};
  if(d.rateLimited===true||d.capabilityBlocked===true)return false;
  const failures=[...(Array.isArray(d.failures)?d.failures:[]),...(Array.isArray(d.selectedBookmakerConsensus?.failures)?d.selectedBookmakerConsensus.failures:[])];
  if(!failures.length)return true;
  return failures.some(row=>['insufficient_bookmakers','THIRD_BOOKMAKER_UNAVAILABLE','BET365_MISSING','bet365_missing','bet365_verification_required'].includes(clean(row?.reason||row?.code)));
}
function bet365Markets(payload={}){const books=payload?.bookmakers||{};const key=Object.keys(books).find(name=>clean(name).toLowerCase()==='bet365');return key&&Array.isArray(books[key])?books[key]:[];}
function freshMarkets(payload={},nowMs=Date.now()){
  return bet365Markets(payload).flatMap(market=>{const timestamp=market?.updatedAt||payload?.updatedAt||null,age=nowMs-Date.parse(timestamp||'');return Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS?[{...market,updatedAt:timestamp,timestamp}]:[];});
}
function transportSafeQuote(quote={}){
  const team=clean(quote?.team).toLowerCase();
  if(!team)return quote;
  const family=clean(quote?.family||quote?.market).toLowerCase();
  return{...quote,family:family||quote.family,market:`${family}::${team}`,transportMarketIdentity:`${family}::${team}`,team};
}
function normalizeRichBet365Markets(candidate={},payload={},nowMs=Date.now()){
  const markets=freshMarkets(payload,nowMs);if(!markets.length)return[];
  return fullMarketNormalizer.normalizeBet365MarketRows(markets,{bookmaker:'Bet365',timestamp:payload?.updatedAt||null,context:{homeTeam:candidate?.homeTeam||candidate?.home,awayTeam:candidate?.awayTeam||candidate?.away}})
    .filter(quote=>taxonomy.autoEligibleMarketQuote(quote)&&Number.isFinite(Number(quote?.decimalOdd))&&Number(quote.decimalOdd)>1)
    .map(transportSafeQuote);
}
function quoteKey(quote={}){return[clean(quote.bookmaker).toLowerCase(),taxonomy.marketIdentity(quote),clean(quote.selection)].join('|');}
function mergeExact(candidate={},bet365Odds=[]){const merged=new Map();for(const quote of [...(Array.isArray(candidate?.odds)?candidate.odds:[]),...bet365Odds]){if(!quote)continue;merged.set(quoteKey(quote),quote);}return[...merged.values()];}
async function recoverBet365Independent(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),input=Array.isArray(candidates)?candidates:[];
  const events=[],failures=[];let requests=0,rateLimited=false,richQuotes=0;
  if(!apiKey||!input.length||typeof adapter?.fetchMultiEventConsensus!=='function')return{events,discovery:{attempted:false,requests,failures,rateLimited,richQuotes}};
  for(let offset=0;offset<input.length;offset+=MAX_MULTI_EVENT_IDS){
    if(rateLimited)break;
    const batch=input.slice(offset,offset+MAX_MULTI_EVENT_IDS);
    try{
      requests++;
      const result=await adapter.fetchMultiEventConsensus(apiKey,batch,['Bet365'],fetchImpl);
      const byId=new Map((Array.isArray(result?.payload)?result.payload:[]).map(item=>[clean(item?.id),item]).filter(([id])=>id));
      for(const candidate of batch){
        const payload=byId.get(clean(candidate?.id));
        if(!payload){failures.push({eventId:clean(candidate?.id)||null,reason:'BET365_ODDS_PAYLOAD_MISSING'});continue;}
        const bet365=normalizeRichBet365Markets(candidate,payload,nowMs);
        richQuotes+=bet365.length;
        if(!bet365.length){failures.push({eventId:clean(candidate?.id)||null,reason:'BET365_FRESH_AUTO_ELIGIBLE_MARKETS_MISSING'});continue;}
        events.push({...candidate,odds:mergeExact(candidate,bet365),consensusMarket:null,valueLaneHint:'BET365_INDEPENDENT',evidenceRole:'BET365_INDEPENDENT_RECOVERY'});
      }
    }catch(error){
      const reason=clean(error?.message||error);failures.push({eventIds:batch.map(x=>clean(x?.id)).filter(Boolean),reason});
      if(reason==='odds_api_io_http_429')rateLimited=true;
    }
  }
  return{events,discovery:{attempted:true,requests,candidatesReceived:input.length,eventsRecovered:events.length,richQuotes,failures,rateLimited,mode:'BET365_INDEPENDENT_RICH_MARKET_BATCH_RECOVERY',exactMarketIdentity:true,teamTransportIdentitySafe:true,thresholdsUnchanged:true,humanReviewStillRequired:true}};
}
function installBet365IndependentRecovery(adapter){
  if(!adapter||adapter[INSTALL_MARK]===true)return adapter;
  const original=adapter.fetchOddsApiIoConsensusFeed;if(typeof original!=='function')return adapter;
  adapter.fetchOddsApiIoConsensusFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null){
    const feed=await original.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    if(!recoverable(feed))return feed;
    const candidates=Array.isArray(candidatesInput)?candidatesInput:[];
    const recovery=await recoverBet365Independent(adapter,env,fetchImpl,nowMs,candidates);
    if(!recovery.events.length)return{...feed,discovery:{...(feed?.discovery||{}),bet365IndependentRecovery:recovery.discovery}};
    return{...feed,events:recovery.events,discovery:{...(feed?.discovery||{}),eventsAccepted:recovery.events.length,bet365IndependentRecovery:recovery.discovery,recoveryTriggeredBy:'CONSENSUS_EMPTY_BUT_EXACT_BET365_AVAILABLE'}};
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});return adapter;
}
module.exports={MAX_MULTI_EVENT_IDS,MAX_QUOTE_AGE_MS,recoverable,bet365Markets,freshMarkets,transportSafeQuote,normalizeRichBet365Markets,mergeExact,recoverBet365Independent,installBet365IndependentRecovery};