const PREVIEW_KEY='feed:ingestion:last-preview:v1';

function safeJson(value,fallback=null){try{return JSON.parse(value);}catch{return fallback;}}
function num(value){const n=Number(value);return Number.isFinite(n)?n:0;}
function clean(value){return String(value??'').trim();}
function topRejections(rejectionReasons={}){
  return Object.entries(rejectionReasons||{})
    .map(([reason,count])=>({reason,count:num(count)}))
    .sort((a,b)=>b.count-a.count||a.reason.localeCompare(b.reason));
}
function familyRows(rows=[]){
  return (Array.isArray(rows)?rows:[]).map(row=>({
    family:clean(row?.family)||'UNKNOWN',
    requested:num(row?.requested),
    normalized:num(row?.normalized),
    bet365Verified:num(row?.bet365Verified),
    exactIdentity:num(row?.exactIdentity),
    structurallyEligible:num(row?.positiveValue),
    committeeApproved:num(row?.committeeApproved),
    humanReviewReady:num(row?.eligibleForReview),
    rejectionReasons:row?.rejectionReasons||{}
  })).sort((a,b)=>b.requested-a.requested||a.family.localeCompare(b.family));
}
function evSummary(value){
  if(!value||typeof value!=='object')return null;
  const compact={};
  for(const [key,row] of Object.entries(value)){
    if(row&&typeof row==='object')compact[key]={
      evaluated:num(row.evaluated??row.processed??row.count),
      positive:num(row.positive??row.positiveExpectedValue??row.positiveEv),
      blocked:num(row.blocked),
      nearestBlocker:row.nearestBlocker||row.blocker||null
    };
  }
  return Object.keys(compact).length?compact:value;
}
async function readLastPrematchFunnel(env={}){
  const store=env?.LIVE_KV||env?.BETPRO_MEMORY||null;
  if(!store?.get)return{ok:false,reason:'KV_UNAVAILABLE'};
  const preview=safeJson(await store.get(PREVIEW_KEY),null);
  if(!preview)return{ok:false,reason:'NO_PERSISTED_PREMATCH_PREVIEW'};
  const families=familyRows(preview.marketFamilySurvival);
  return{
    ok:true,
    sourceKey:PREVIEW_KEY,
    observedRun:{
      fetchedAt:preview.fetchedAt||null,
      completedAt:preview.completedAt||null,
      source:preview.source||null,
      selectedProvider:preview.selectedProvider||null,
      eventsReceived:num(preview.eventsReceived),
      opportunitiesAccepted:num(preview.opportunitiesAccepted),
      opportunitiesRejected:num(preview.opportunitiesRejected),
      picksReadyForReview:Array.isArray(preview.picks)?preview.picks.length:0,
      providerError:preview?.metrics?.providerError||null
    },
    topRejections:topRejections(preview.rejectionReasons),
    families,
    expectedValueDecomposition:evSummary(preview.expectedValueDecomposition),
    diagnosis:{
      exploratoryOnly:num(preview?.rejectionReasons?.market_exploratory_only),
      staleQuote:num(preview?.rejectionReasons?.stale_quote),
      marketIncomplete:num(preview?.rejectionReasons?.market_incomplete),
      bet365VerificationRequired:num(preview?.rejectionReasons?.bet365_verification_required),
      modelEvaluatedFamilies:families.filter(row=>row.structurallyEligible>0).map(row=>row.family),
      zeroNormalizedFamilies:families.filter(row=>row.requested>0&&row.normalized===0).map(row=>row.family)
    },
    safety:{readOnly:true,providerCalls:false,oddsExposed:false,secretsExposed:false,gatesChanged:false}
  };
}

module.exports={PREVIEW_KEY,readLastPrematchFunnel,topRejections,familyRows};
