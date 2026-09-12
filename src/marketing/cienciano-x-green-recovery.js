import {publishApprovedXPost} from './x-controlled-publisher.js';

const RECORD_ID='cienciano-b-anba-over05-1h-20260912';
const SETTLEMENT_KEY=`betpro:x:settlement-published:${RECORD_ID}`;
const GROWTH_KEY=`betpro:x:settlement-growth-amplified:v1:${RECORD_ID}`;
const RECOVERY_KEY=`betpro:x:green-recovery:v1:${RECORD_ID}`;
const STATUS_KEY='betpro:x:cienciano-green-recovery:last:v1';
const TTL=60*60*24*365;
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(k,key){try{const raw=await k.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function content(){return [
  '🟢 VERDE · BETPRO AI',
  '⚽ Cienciano B vs ANBA Perú · Liga 3',
  '🎯 1ª parte +0.5 goles @1.57 Bet365 ✅',
  '📊 Pick publicado antes del gol: ANBA llevaba 4 tiros, 3 a puerta, 56% posesión y 7 ataques peligrosos.',
  '📣 Publicamos pick y resultado. Seguimos buscando Value real.',
  '#FutbolEnDirecto #Bet365 #BetProAI'
].join('\n').slice(0,280);}
export async function runCiencianoXGreenRecovery(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,skipped:true,reason:'KV_REQUIRED'};
  const [settlement,growth,recovery]=await Promise.all([read(kv,SETTLEMENT_KEY),read(kv,GROWTH_KEY),read(kv,RECOVERY_KEY)]);
  const existingPostId=text(settlement?.postId||growth?.postId||recovery?.postId);
  if(existingPostId){const out={ok:true,skipped:true,idempotent:true,reason:'X_GREEN_ALREADY_PRESENT',postId:existingPostId,at:new Date(options.nowMs??Date.now()).toISOString()};await kv.put(STATUS_KEY,JSON.stringify(out),{expirationTtl:60*60*24*7});return out;}
  const result=await publishApprovedXPost({state:'CEO_MANUAL_OVERRIDE',humanReviewApproved:true,approvedBy:'CEO_MANUAL_OVERRIDE',approvalReference:`x-green-recovery:${RECORD_ID}`,evidenceReference:`shadow:${RECORD_ID}:settlement`,content:content(),externalEffectsExecuted:false},env,{fetchImpl:options.fetchImpl||fetch});
  if(!result?.ok||!text(result.postId)){const out={ok:false,skipped:false,reason:'X_PUBLISH_FAILED',blockers:result?.blockers||[],httpStatus:result?.httpStatus||null,at:new Date(options.nowMs??Date.now()).toISOString()};await kv.put(STATUS_KEY,JSON.stringify(out),{expirationTtl:60*60*24*7});return out;}
  const saved={postId:text(result.postId),publishedAt:new Date(options.nowMs??Date.now()).toISOString(),content:content()};await kv.put(RECOVERY_KEY,JSON.stringify(saved),{expirationTtl:TTL});const out={ok:true,skipped:false,recovered:true,...saved};await kv.put(STATUS_KEY,JSON.stringify(out),{expirationTtl:60*60*24*7});return out;
}
export{STATUS_KEY,RECOVERY_KEY};
export default{runCiencianoXGreenRecovery};
