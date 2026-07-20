const base=require('./provider-orchestrator');
const {DIRECT_PROVIDER_ID,fetchDirectBet365ConsensusFeed}=require('./odds-api-io-direct-consensus-feed');

function clean(value){return String(value??'').trim();}
function directConfigured(env={}){return Boolean(clean(env.BETPRO_ODDS_API_IO_KEY)&&clean(env.BETPRO_API_FOOTBALL_KEY));}
function directEligible(result={},options={}){return options.allowRemote===true&&(options.requestedProvider||'auto')==='auto'&&result?.blocked===true&&directConfigured(options.env);}
async function audit(env={},event={}){const store=env.LIVE_KV||env.BETPRO_MEMORY;if(!store?.put)return;const entry={...event,at:new Date().toISOString()};try{await store.put('provider:audit:direct:last',JSON.stringify(entry),{expirationTtl:60*60*24*30});}catch{}}
async function recoverBlockedProviderResult(result={},options={}){
  if(!directEligible(result,options))return result;
  const startedAt=new Date().toISOString(),attempt={providerId:DIRECT_PROVIDER_ID,startedAt,directFallback:true};
  await audit(options.env,{type:'direct_bet365_consensus_started',requestedProvider:options.requestedProvider||'auto'});
  try{
    const raw=await fetchDirectBet365ConsensusFeed(options.env,options.fetchImpl||fetch,Date.now());
    if(!Array.isArray(raw?.events)||raw.events.length===0){
      const reason=raw?.discovery?.error||'DIRECT_BET365_CONSENSUS_EMPTY';
      attempt.ok=false;attempt.errorType=String(reason).includes('RATE_LIMITED')?'RATE_LIMITED':'EMPTY_RESPONSE';attempt.error=reason;attempt.completedAt=new Date().toISOString();attempt.runtimeDiagnostics={enabled:true,mode:'direct_bet365_consensus_fallback',discovery:raw?.discovery||null};
      await audit(options.env,{type:'direct_bet365_consensus_completed',ok:false,error:reason,discovery:raw?.discovery||null});
      return{...result,attempts:[...(result.attempts||[]),attempt],raw:{source:'blocked',fetchedAt:new Date().toISOString(),events:[],runtimeDiagnostics:attempt.runtimeDiagnostics}};
    }
    const freshness=base.freshness(raw,Number(options.env?.BETPRO_PROVIDER_FRESHNESS_SECONDS||900));
    if(freshness.marketsAccepted===0)throw new Error('provider_stale_data');
    attempt.ok=true;attempt.completedAt=new Date().toISOString();attempt.runtimeDiagnostics={enabled:true,mode:'direct_bet365_consensus_fallback',discovery:raw.discovery||null};
    await audit(options.env,{type:'direct_bet365_consensus_completed',ok:true,events:raw.events.length,discovery:raw.discovery||null});
    return{ok:true,blocked:false,errorType:null,selectedProvider:DIRECT_PROVIDER_ID,requestedProvider:options.requestedProvider||'auto',fallbackUsed:true,attempts:[...(result.attempts||[]),attempt],raw,freshness,providerHealth:result.providerHealth||await base.registry(options.env),startedAt:result.startedAt||startedAt,completedAt:new Date().toISOString()};
  }catch(error){
    const message=clean(error?.message||error),errorType=message.includes('429')||/rate/i.test(message)?'RATE_LIMITED':message.includes('stale')?'STALE_DATA':'NETWORK_ERROR';
    attempt.ok=false;attempt.errorType=errorType;attempt.error=message.slice(0,200);attempt.completedAt=new Date().toISOString();
    await audit(options.env,{type:'direct_bet365_consensus_completed',ok:false,error:attempt.error});
    return{...result,attempts:[...(result.attempts||[]),attempt]};
  }
}
async function orchestrateProviderFetch(options={}){const result=await base.orchestrateProviderFetch(options);return recoverBlockedProviderResult(result,options);}
module.exports={...base,DIRECT_PROVIDER_ID,directConfigured,directEligible,recoverBlockedProviderResult,orchestrateProviderFetch};
