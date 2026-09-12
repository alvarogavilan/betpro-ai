import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v69.js';
import {runCeoManualChileFirstHalfGoal,STATUS_KEY as CEO_MANUAL_CHILE_STATUS_KEY} from '../operations/ceo-manual-live-chile-first-half-goal-20260912.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}

export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/ceo-manual-chile-live')return read(env,CEO_MANUAL_CHILE_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);const extra=Promise.resolve(base).catch(()=>null).then(()=>runCeoManualChileFirstHalfGoal(env,Date.now())).catch(error=>({ok:false,error:String(error?.message||error)}));if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}return extra;}
};

export{Bet365LiveStreamDurableObject};
