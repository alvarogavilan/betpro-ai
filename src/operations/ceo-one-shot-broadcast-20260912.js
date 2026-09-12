const STATUS_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912:v4';
const BASE_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912';
const RECORD_ID='manual-osasuna-espanyol-over45-cards-20260912';
const RECORD_KEY=`betpro:shadow:picks:${RECORD_ID}`;
const PICK_DAY='2026-09-12';
const PICK_MAP_KEY=`betpro:picks:daily-number:${PICK_DAY}:${RECORD_ID}`;
const PICK_COUNTER_KEY=`betpro:picks:daily-counter:${PICK_DAY}`;
function text(v){return String(v??'').trim();}
async function readJson(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function priorXReceipt(kv){
  const keys=[`${BASE_KEY}:receipt:x:v3`,`${BASE_KEY}:receipt:x:v2`,`${BASE_KEY}:receipt:x:v1`,`${BASE_KEY}:v3`,`${BASE_KEY}:v2`,`${BASE_KEY}:v1`];
  for(const key of keys){const value=await readJson(kv,key);const direct=text(value?.tweetId||value?.postId);if(direct)return{postId:direct,source:key};for(const row of Array.isArray(value?.results)?value.results:[]){const id=text(row?.tweetId||row?.postId);if(row?.ok===true&&id)return{postId:id,source:key};}}
  return null;
}
async function ensurePickNumber(kv){
  const mapped=Number(await kv.get(PICK_MAP_KEY));if(Number.isFinite(mapped)&&mapped>0)return mapped;
  const current=Math.max(0,Number(await kv.get(PICK_COUNTER_KEY))||0),next=current+1;
  await kv.put(PICK_COUNTER_KEY,String(next),{expirationTtl:172800});
  await kv.put(PICK_MAP_KEY,String(next),{expirationTtl:172800});
  return next;
}
export async function runCeoOneShotBroadcast(env={},nowMs=Date.now()){
  const kv=env?.LIVE_KV||env?.BETPRO_MEMORY;if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  let record=await readJson(kv,RECORD_KEY);const pickNumber=record?.pickNumber||await ensurePickNumber(kv),xReceipt=await priorXReceipt(kv),now=new Date(nowMs).toISOString();
  if(!record){
    record={
      recordId:RECORD_ID,fixtureId:'manual-osasuna-espanyol-2026-09-12',state:'HUMAN_APPROVED',createdAt:now,approvedAt:now,pickDay:PICK_DAY,pickNumber,
      odds:1.50,market:'total_cards',selection:'over',humanReviewApproved:true,
      humanReviewDecision:{decision:'APPROVE',approvedBy:'CEO_ALVARO',approvalReference:'explicit-chat-approval-2026-09-12',destinations:[]},
      publication:{homeTeam:'Osasuna',awayTeam:'Espanyol',competition:'LaLiga',kickoff:'2026-09-12T14:15:00.000Z',market:'total_cards',selection:'over',line:4.5,odds:1.50,bet365Verified:true,committeeApproved:true,evidenceReference:'manual-ceo-approved-card-pick-2026-09-12',sportsThesis:'Osasuna 10 amarillas en 4 jornadas y Espanyol 14 en 4; árbitro Luis Bestard Servera con perfil disciplinario elevado. Muestra corta, sin garantía de resultado.'},
      delivery:{publicFanout:[]},publicationDelivery:{x:xReceipt?{ok:true,sent:true,postId:xReceipt.postId,publishedAt:now}:undefined},x:xReceipt?{sent:true,postId:xReceipt.postId,publishedAt:now}:undefined,
      auditTrail:[{event:'CEO_MANUAL_PICK_CANONICALIZED',at:now,source:'repair_after_duplicate_broadcast',externalEffectsExecuted:false}]
    };
    await kv.put(RECORD_KEY,JSON.stringify(record));
    await kv.put('betpro:shadow:picks:latest',JSON.stringify({key:RECORD_KEY,recordId:RECORD_ID,createdAt:record.createdAt,state:record.state}));
  }else if(!record.pickNumber){record={...record,pickDay:PICK_DAY,pickNumber};await kv.put(RECORD_KEY,JSON.stringify(record));}
  const status={ok:true,disabled:true,at:now,recordId:RECORD_ID,pickNumber,canonicalRecord:true,xLinked:Boolean(xReceipt?.postId),externalEffectsExecuted:false,reason:'DUPLICATE_BROADCAST_DISABLED_AND_CANONICAL_TRACKING_RESTORED',settlement:{automatic:true,cardMarketSupported:true,replyToOriginalX:Boolean(xReceipt?.postId)}};
  await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});return status;
}
export {STATUS_KEY,RECORD_ID,RECORD_KEY};
export default {runCeoOneShotBroadcast};
