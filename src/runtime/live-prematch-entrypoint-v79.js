import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v78.js';
import {runLiveDirectPublicationV2} from '../operations/live-direct-publication-v2.js';

const STATUS_KEY='operations:live-direct-v2:last:v1';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function runAndPersist(env){const result=await runLiveDirectPublicationV2(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}));try{await store(env)?.put?.(STATUS_KEY,JSON.stringify({...result,at:new Date().toISOString()}),{expirationTtl:604800});}catch{}return result;}

export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/live-direct-v2')return read(env,STATUS_KEY).then(status=>new Response(JSON.stringify({ok:Boolean(status),status}),{status:status?200:404,headers:JSON_HEADERS}));
  if(path==='/api/operations/live-direct-v2/force'){
   const result=await runAndPersist(env);
   return new Response(JSON.stringify(result),{status:result?.ok===false?500:200,headers:JSON_HEADERS});
  }
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const extra=Promise.resolve(base).catch(()=>null).then(()=>runAndPersist(env));
  if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
  return extra;
 }
};
export{Bet365LiveStreamDurableObject};