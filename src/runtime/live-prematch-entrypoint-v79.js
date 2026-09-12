import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v78.js';
import {runLiveDirectPublicationV2} from '../operations/live-direct-publication-v2.js';

export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/api/operations/live-direct-v2/force'){
   const result=await runLiveDirectPublicationV2(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}));
   return new Response(JSON.stringify(result),{status:result?.ok===false?500:200,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
  }
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const extra=Promise.resolve(base).catch(()=>null).then(()=>runLiveDirectPublicationV2(env,{nowMs:Date.now()})).catch(error=>({ok:false,error:String(error?.message||error)}));
  if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
  return extra;
 }
};
export{Bet365LiveStreamDurableObject};