import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v74.js';
import {runOsasunaEspanyolCardGreen,STATUS_KEY as OSASUNA_STATUS_KEY} from '../operations/osasuna-espanyol-card-green-20260912.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/osasuna-espanyol-card-green')return read(env,OSASUNA_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/api/operations/osasuna-espanyol-card-green/force'){
    const result=await runOsasunaEspanyolCardGreen(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}));
    return json(result,result?.ok===false?500:200);
  }
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);const extra=Promise.resolve(base).catch(()=>null).then(()=>runOsasunaEspanyolCardGreen(env,{nowMs:Date.now()})).catch(error=>({ok:false,error:String(error?.message||error)}));if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}return extra;}
};
export{Bet365LiveStreamDurableObject};