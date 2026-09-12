import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v74.js';
import {runOsasunaEspanyolCardGreen,STATUS_KEY as OSASUNA_STATUS_KEY} from '../operations/osasuna-espanyol-card-green-20260912.js';
import {runSettlementDeliveryReconciler,STATUS_KEY as DELIVERY_STATUS_KEY} from '../operations/settlement-delivery-reconciler.js';
import {runCardSettlementLabelRepair,STATUS_KEY as CARD_LABEL_STATUS_KEY} from '../operations/card-settlement-label-repair.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

async function runImmediateSettlementDelivery(env){
 const green=await runOsasunaEspanyolCardGreen(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}));
 const delivery=await runSettlementDeliveryReconciler(env,{limit:50}).catch(error=>({ok:false,error:String(error?.message||error)}));
 const cardLabels=await runCardSettlementLabelRepair(env,{limit:25}).catch(error=>({ok:false,error:String(error?.message||error)}));
 return{ok:green?.ok!==false&&delivery?.ok!==false&&cardLabels?.ok!==false,green,delivery,cardLabels};
}

export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/osasuna-espanyol-card-green')return read(env,OSASUNA_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/settlement-delivery-reconciler')return read(env,DELIVERY_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/health/card-settlement-label-repair')return read(env,CARD_LABEL_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/api/operations/osasuna-espanyol-card-green/force'||path==='/api/operations/settlement-delivery/force'||path==='/api/operations/card-settlement-label-repair/force'){
    const result=await runImmediateSettlementDelivery(env);
    return json(result,result?.ok?200:500);
  }
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const extra=Promise.resolve(base).catch(()=>null).then(()=>runImmediateSettlementDelivery(env)).catch(error=>({ok:false,error:String(error?.message||error)}));
  if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
  return extra;
 }
};
export{Bet365LiveStreamDurableObject};