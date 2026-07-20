const base=require('./provider-orchestrator-base');
const {DIRECT_PROVIDER_ID,fetchDirectBet365ConsensusFeed}=require('./odds-api-io-direct-consensus-feed');

const DIRECT_NON_RECOVERABLE_ERRORS=new Set([base.ERRORS.RATE_LIMITED,base.ERRORS.AUTH_ERROR]);
function clean(value){return String(value??'').trim();}
function directConfigured(env={}){return Boolean(clean(env.BETPRO_ODDS_API_IO_KEY)&&clean(env.BETPRO_API_FOOTBALL_KEY));}
function directBlockedByAttempt(result={}){
  return (Array.isArray(result?.attempts)?result.attempts:[]).some(attempt=>DIRECT_NON_RECOVERABLE_ERRORS.has(attempt?.errorType));
}
function directEligible(result={},options={}){
  return options.allowRemote===true
    && clean(options.requestedProvider||'auto').toLowerCase()==='auto'
    && result?.blocked===true
    && result?.errorType==='ALL_PROVIDERS_FAILED'
    && !directBlockedByAttempt(result)
    && directConfigured(options.env);
}
function directStore(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function directAudit(env={},entry={}){
  const store=directStore(env),payload={...entry,at:new Date().toISOString()};
  if(store?.put){
    try{await store.put('provider:audit:direct:last',JSON.stringify(payload),{expirationTtl:60*60*24*30});}catch{}
  }
  return payload;
}
function appendDirectFailure(result={},attempt={},runtimeDiagnostics=null){
  return{
    ...result,
    attempts:[...(Array.isArray(result.attempts)?result.attempts:[]),attempt],
    raw:{source:'blocked',fetchedAt:new Date().toISOString(),events:[],runtimeDiagnostics:runtimeDiagnostics||result?.raw?.runtimeDiagnostics||null}
  };
}
async function recoverWithDirectConsensus(result={},options={}){
  if(!directEligible(result,options))return result;
  const startedAt=new Date().toISOString(),attempt={providerId:DIRECT_PROVIDER_ID,startedAt,directFallback:true,internalProviderBudgetBypassed:true};
  await directAudit(options.env,{type:'direct_consensus_started',requestedProvider:'auto'});
  try{
    const raw=await fetchDirectBet365ConsensusFeed(options.env,options.fetchImpl||fetch,Date.now());
    const runtimeDiagnostics={enabled:true,mode:'direct_bet365_catalog_consensus',discovery:raw?.discovery||null};
    if(!Array.isArray(raw?.events)||raw.events.length===0){
      const reason=clean(raw?.discovery?.error||'DIRECT_THREE_BOOKMAKER_CONSENSUS_EMPTY');
      attempt.ok=false;
      attempt.errorType=/rate/i.test(reason)?base.ERRORS.RATE_LIMITED:base.ERRORS.EMPTY_RESPONSE;
      attempt.error=base.redactText(reason);
      attempt.completedAt=new Date().toISOString();
      attempt.runtimeDiagnostics=runtimeDiagnostics;
      await directAudit(options.env,{type:'direct_consensus_completed',ok:false,error:attempt.error,diagnostics:raw?.discovery||null});
      return appendDirectFailure(result,attempt,runtimeDiagnostics);
    }
    const freshness=base.freshness(raw,Number(options.env?.BETPRO_PROVIDER_FRESHNESS_SECONDS||900));
    if(freshness.marketsAccepted===0)throw new Error('provider_stale_data');
    attempt.ok=true;
    attempt.completedAt=new Date().toISOString();
    attempt.runtimeDiagnostics=runtimeDiagnostics;
    await directAudit(options.env,{type:'direct_consensus_completed',ok:true,events:raw.events.length,bookmakers:raw?.discovery?.bookmakers||[]});
    return{
      ok:true,
      blocked:false,
      errorType:null,
      selectedProvider:'the-odds-api',
      directProviderId:DIRECT_PROVIDER_ID,
      requestedProvider:'auto',
      fallbackUsed:true,
      attempts:[...(Array.isArray(result.attempts)?result.attempts:[]),attempt],
      raw,
      freshness,
      providerHealth:result.providerHealth||await base.registry(options.env),
      startedAt:result.startedAt||startedAt,
      completedAt:new Date().toISOString()
    };
  }catch(error){
    const message=clean(error?.message||error),errorType=/429|rate/i.test(message)?base.ERRORS.RATE_LIMITED:/stale/i.test(message)?base.ERRORS.STALE_DATA:base.ERRORS.NETWORK_ERROR;
    attempt.ok=false;
    attempt.errorType=errorType;
    attempt.error=base.redactText(message);
    attempt.completedAt=new Date().toISOString();
    await directAudit(options.env,{type:'direct_consensus_completed',ok:false,error:attempt.error});
    return appendDirectFailure(result,attempt);
  }
}
async function orchestrateProviderFetch(options={}){
  const result=await base.orchestrateProviderFetch(options);
  return recoverWithDirectConsensus(result,options);
}

module.exports={...base,DIRECT_PROVIDER_ID,DIRECT_NON_RECOVERABLE_ERRORS,directConfigured,directBlockedByAttempt,directEligible,directAudit,recoverWithDirectConsensus,orchestrateProviderFetch};
