import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v76.js';
import {runCiencianoAnbaLive,STATUS_KEY as CIENCIANO_STATUS_KEY} from '../operations/cienciano-b-anba-over05-1h-20260912.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

export default{
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/health/cienciano-anba-live')return read(env,CIENCIANO_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));
  if(path==='/api/operations/cienciano-anba-live/force'){
   const result=await runCiencianoAnbaLive(env,Date.now()).catch(error=>({ok:false,error:String(error?.message||error)}));
   return json(result,result?.ok?200:500);
  }
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){
  const base=runtime.scheduled(controller,env,ctx);
  const publish=Promise.resolve(base).catch(()=>null).then(()=>runCiencianoAnbaLive(env,Date.now())).catch(error=>({ok:false,error:String(error?.message||error)}));
  if(ctx?.waitUntil){ctx.waitUntil(publish);return base;}
  return publish;
 }
};
export{Bet365LiveStreamDurableObject};