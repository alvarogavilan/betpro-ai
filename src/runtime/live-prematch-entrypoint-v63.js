import runtime from './live-prematch-entrypoint-v62.js';
import {buildDerivedRapidSportsReport} from '../intelligence/rapid-sports-derived-market-evidence.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const SCAN_LOCK_PREFIX='operations:rapid-sports-derived-markets:scan-lock:v1:';
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function persist(env,report){try{await store(env)?.put?.(STATUS_KEY,JSON.stringify(report),{expirationTtl:7*24*60*60});}catch{}return report;}
async function scan(env){return persist(env,await buildDerivedRapidSportsReport(env));}
async function read(env){try{const raw=await store(env)?.get?.(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function shouldScanThisMinute(env,scheduledTime=Date.now()){
  const kv=store(env);if(!kv)return true;
  const minuteBucket=Math.floor(Number(scheduledTime||Date.now())/60000);
  const key=`${SCAN_LOCK_PREFIX}${minuteBucket}`;
  try{
    if(await kv.get(key))return false;
    await kv.put(key,'1',{expirationTtl:120});
    return true;
  }catch{return true;}
}
async function scanOncePerMinute(env,scheduledTime){
  if(!(await shouldScanThisMinute(env,scheduledTime)))return null;
  return scan(env);
}
export default{
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/rapid-sports-derived-markets'){
      const cached=await read(env);return json(cached||{ok:false,reason:'NO_DERIVED_MARKET_SCAN_YET'},cached?200:404);
    }
    return runtime.fetch(request,env,ctx);
  },
  async scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    ctx?.waitUntil?.(scanOncePerMinute(env,controller?.scheduledTime||Date.now()).catch(()=>null));
    return base;
  }
};
export{STATUS_KEY,SCAN_LOCK_PREFIX,scan,read,shouldScanThisMinute,scanOncePerMinute};
