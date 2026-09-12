import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v70.js';
import {runQualifiedPrematchAutoPublication,STATUS_KEY as PREMATCH_AUTO_STATUS_KEY} from '../operations/qualified-prematch-auto-publication.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}

export default{
  fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/qualified-prematch-auto-publication')return read(env,PREMATCH_AUTO_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    const extra=Promise.resolve(base).catch(()=>null).then(()=>runQualifiedPrematchAutoPublication(env,{nowMs:Date.now()})).catch(error=>({ok:false,error:String(error?.message||error)}));
    if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
    return extra;
  }
};

export{Bet365LiveStreamDurableObject};
