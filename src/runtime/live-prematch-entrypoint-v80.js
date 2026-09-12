import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v79.js';
import {runSettlementGrowthAmplifier,STATUS_KEY as GROWTH_STATUS_KEY} from '../marketing/settlement-growth-amplifier.js';
import {runSettlementDeliveryReconciler,STATUS_KEY as DELIVERY_STATUS_KEY} from '../operations/settlement-delivery-reconciler.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function runRestoredDistribution(env){
 const delivery=await runSettlementDeliveryReconciler(env,{limit:50}).catch(error=>({ok:false,error:String(error?.message||error)}));
 const growth=await runSettlementGrowthAmplifier(env,{nowMs:Date.now(),limit:12}).catch(error=>({ok:false,error:String(error?.message||error)}));
 return{ok:delivery?.ok!==false&&growth?.ok!==false,delivery,growth,at:new Date().toISOString()};
}
export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/settlement-growth-amplifier')return read(env,GROWTH_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/settlement-delivery-reconciler')return read(env,DELIVERY_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/api/operations/restored-distribution/force'){const result=await runRestoredDistribution(env);return json(result,result?.ok?200:500);}
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const extra=Promise.resolve(base).catch(()=>null).then(()=>runRestoredDistribution(env));
  if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
  return extra;
 }
};
export{Bet365LiveStreamDurableObject};
