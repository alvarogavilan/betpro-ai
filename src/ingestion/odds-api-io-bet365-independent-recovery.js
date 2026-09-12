const INSTALL_MARK=Symbol.for('betpro.oddsApiIoBet365IndependentRecoveryInstalled');
const MAX_MULTI_EVENT_IDS=10;
function clean(value){return String(value??'').trim();}
function recoverable(feed={}){
  if(Array.isArray(feed?.events)&&feed.events.length)return false;
  const d=feed?.discovery||{};
  if(d.rateLimited===true||d.capabilityBlocked===true)return false;
  const failures=[...(Array.isArray(d.failures)?d.failures:[]),...(Array.isArray(d.selectedBookmakerConsensus?.failures)?d.selectedBookmakerConsensus.failures:[])];
  if(!failures.length)return true;
  return failures.some(row=>['insufficient_bookmakers','THIRD_BOOKMAKER_UNAVAILABLE','BET365_MISSING','bet365_missing','bet365_verification_required'].includes(clean(row?.reason||row?.code)));
}
function mergeExact(adapter,candidate={},bet365Odds=[]){
  if(typeof adapter?.mergeConsensusOdds==='function')return adapter.mergeConsensusOdds(Array.isArray(candidate?.odds)?candidate.odds:[],bet365Odds);
  return [...(Array.isArray(candidate?.odds)?candidate.odds:[]),...bet365Odds];
}
async function recoverBet365Independent(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),candidates=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),input=Array.isArray(candidates)?candidates:[];
  const events=[],failures=[];let requests=0,rateLimited=false;
  if(!apiKey||!input.length||typeof adapter?.fetchMultiEventConsensus!=='function')return{events,discovery:{attempted:false,requests,failures,rateLimited}};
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
        const bet365=adapter.normalizeBet365Markets(candidate,payload,nowMs);
        if(!bet365.length){failures.push({eventId:clean(candidate?.id)||null,reason:'BET365_FRESH_GOVERNED_MARKETS_MISSING'});continue;}
        events.push({...candidate,odds:mergeExact(adapter,candidate,bet365),consensusMarket:null,valueLaneHint:'BET365_INDEPENDENT',evidenceRole:'BET365_INDEPENDENT_RECOVERY'});
      }
    }catch(error){
      const reason=clean(error?.message||error);failures.push({eventIds:batch.map(x=>clean(x?.id)).filter(Boolean),reason});
      if(reason==='odds_api_io_http_429')rateLimited=true;
    }
  }
  return{events,discovery:{attempted:true,requests,candidatesReceived:input.length,eventsRecovered:events.length,failures,rateLimited,mode:'BET365_INDEPENDENT_BATCH_RECOVERY',thresholdsUnchanged:true,humanReviewStillRequired:true}};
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
module.exports={MAX_MULTI_EVENT_IDS,recoverable,recoverBet365Independent,installBet365IndependentRecovery};