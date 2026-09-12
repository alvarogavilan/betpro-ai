import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v73.js';
import {runCardSettlementLabelRepair,STATUS_KEY as CARD_LABEL_STATUS_KEY} from '../operations/card-settlement-label-repair.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

export default{
 fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/card-settlement-label-repair')return read(env,CARD_LABEL_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const repair=Promise.resolve(base).catch(()=>null).then(()=>runCardSettlementLabelRepair(env,{limit:25})).catch(error=>({ok:false,error:String(error?.message||error)}));
  if(ctx?.waitUntil){ctx.waitUntil(repair);return base;}
  return repair;
 }
};
export{Bet365LiveStreamDurableObject};