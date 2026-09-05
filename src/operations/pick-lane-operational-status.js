export * from './pick-lane-operational-status-telemetry.js';
import * as telemetry from './pick-lane-operational-status-telemetry.js';

const STATUS_NOTIFICATION_DISABLED_REASON='CEO_STATUS_TELEGRAM_DISABLED';

function safeNumber(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function safeText(value,max=120){const text=String(value??'').trim();return text?text.slice(0,max):null;}
function safeAggregate(row={},identityFields=[]){
  const out={};
  for(const field of identityFields){const value=safeText(row[field]);if(value!==null)out[field]=value;}
  if(Object.prototype.hasOwnProperty.call(row,'line'))out.line=safeNumber(row.line);
  if(Object.prototype.hasOwnProperty.call(row,'sampleSize'))out.sampleSize=safeNumber(row.sampleSize)??0;
  for(const field of ['avgBetProProbabilityPct','avgBet365BreakEvenProbabilityPct','avgEdgePct','avgExpectedValuePct'])out[field]=safeNumber(row[field]);
  for(const field of ['positiveEvCount','nonPositiveEvCount','modelNotEvaluatedInsufficientDataCount','modelNotEvaluatedInsufficientDataWithFetchErrorsCount','modelNotEvaluatedUnsupportedMarketCount','modelEvaluatedMarketDisagreementCount','modelEvaluatedNonPositiveCount'])out[field]=safeNumber(row[field])??0;
  out.valueLanes=Array.isArray(row.valueLanes)?row.valueLanes.map(value=>safeText(value,80)).filter(Boolean).slice(0,8):[];
  out.distinctHistoricalFetchErrors=Array.isArray(row.distinctHistoricalFetchErrors)?row.distinctHistoricalFetchErrors.map(value=>safeText(value,120)).filter(Boolean).slice(0,8):[];
  return out;
}
function safeExpectedValueDecomposition(input={}){
  const source=input?.feedResult?.expectedValueDecomposition;
  if(!source||typeof source!=='object')return null;
  const byFamily=Array.isArray(source.byFamily)?source.byFamily.slice(0,40).map(row=>safeAggregate(row,['family'])):[];
  const byLeague=Array.isArray(source.byLeague)?source.byLeague.slice(0,40).map(row=>safeAggregate(row,['league'])):[];
  const byMarketSelection=Array.isArray(source.byMarketSelection)?source.byMarketSelection.slice(0,120).map(row=>safeAggregate(row,['family','selection','period'])):[];
  if(!byFamily.length&&!byLeague.length&&!byMarketSelection.length)return null;
  return{byFamily,byLeague,byMarketSelection,selectionLevelAggregateNoCandidateIdentity:true,rawOddsExcluded:true};
}

export async function notifyPickLaneOperationalStatus(){
  return{ok:true,notified:false,idempotent:true,skipped:STATUS_NOTIFICATION_DISABLED_REASON,privateDestination:true};
}

export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=await telemetry.attachManualPrematchAudit(env,telemetry.buildPickLaneOperationalStatus(input));
  const expectedValueDecomposition=safeExpectedValueDecomposition(input);
  if(expectedValueDecomposition)status.prematch={...status.prematch,expectedValueDecomposition};
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'},notificationStatus=status;
  try{
    persistence=await telemetry.persistPickLaneOperationalStatus(env,status);
    if(persistence?.persisted===true){
      const merged=await telemetry.readPickLaneOperationalStatus(env);
      if(merged)notificationStatus=merged;
    }
  }catch(error){
    persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};
  }
  const notification=await notifyPickLaneOperationalStatus(env,notificationStatus,options);
  return{status:notificationStatus,persistence,notification:{ok:true,notified:false,idempotent:true,skipped:notification.skipped,privateDestination:true,messageReceiptPresent:false,chatReceiptPresent:false,error:null}};
}

export{STATUS_NOTIFICATION_DISABLED_REASON,safeExpectedValueDecomposition};
export default{...telemetry.default,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};