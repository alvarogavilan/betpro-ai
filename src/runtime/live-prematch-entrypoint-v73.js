import runtime,{Bet365LiveStreamDurableObject} from './live-prematch-entrypoint-v72.js';
import {runQualifiedPrematchAutoPublication,STATUS_KEY as PREMATCH_AUTO_STATUS_KEY} from '../operations/qualified-prematch-auto-publication.js';

const RAPID_STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const BARRIER_STATUS_KEY='operations:rapid-prematch-zero-touch-barrier:last:v1';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function write(env,key,value,ttl=172800){try{await store(env)?.put?.(key,JSON.stringify(value),{expirationTtl:ttl});}catch{}return value;}
function minuteBucket(ms){return Math.floor(Number(ms||Date.now())/60000);}
async function waitForSameTickRapidScan(env,scheduledTime=Date.now(),maxWaitMs=20000){
  const targetBucket=minuteBucket(scheduledTime),started=Date.now();
  while(Date.now()-started<maxWaitMs){
    const status=await read(env,RAPID_STATUS_KEY),generated=Number(status?.generatedAtMs??Date.parse(status?.generatedAt||''));
    if(Number.isFinite(generated)&&minuteBucket(generated)>=targetBucket)return{ok:true,fresh:true,waitedMs:Date.now()-started,generatedAt:status.generatedAt||new Date(generated).toISOString(),generatedAtMs:generated};
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  return{ok:false,fresh:false,waitedMs:Date.now()-started,blocker:'SAME_TICK_RAPID_SCAN_TIMEOUT'};
}
async function runDelayedPrematchPublication(env,scheduledTime=Date.now()){
  const barrier=await waitForSameTickRapidScan(env,scheduledTime);
  const publication=barrier.fresh===true
    ?await runQualifiedPrematchAutoPublication(env,{nowMs:Date.now()}).catch(error=>({ok:false,error:String(error?.message||error)}))
    :{ok:false,skipped:true,blocker:barrier.blocker};
  return write(env,BARRIER_STATUS_KEY,{ok:barrier.fresh===true&&publication?.ok!==false,at:new Date().toISOString(),scheduledTime,barrier,publicationStatusKey:PREMATCH_AUTO_STATUS_KEY,publication});
}

export default{
  fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/rapid-prematch-zero-touch')return Promise.all([read(env,BARRIER_STATUS_KEY),read(env,PREMATCH_AUTO_STATUS_KEY)]).then(([barrier,publication])=>json({ok:Boolean(barrier),barrier,publication},barrier?200:404));
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx),scheduledTime=Number(controller?.scheduledTime||Date.now());
    const extra=runDelayedPrematchPublication(env,scheduledTime).catch(error=>({ok:false,error:String(error?.message||error)}));
    if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}
    return Promise.resolve(base).catch(()=>null).then(()=>extra);
  }
};

export{Bet365LiveStreamDurableObject,RAPID_STATUS_KEY,BARRIER_STATUS_KEY,waitForSameTickRapidScan,runDelayedPrematchPublication};
