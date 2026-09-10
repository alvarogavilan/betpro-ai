import runtime from './live-prematch-entrypoint-v62.js';
import {buildDerivedRapidSportsReport} from '../intelligence/rapid-sports-derived-market-evidence.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function persist(env,report){try{await store(env)?.put?.(STATUS_KEY,JSON.stringify(report),{expirationTtl:7*24*60*60});}catch{}return report;}
async function scan(env){return persist(env,await buildDerivedRapidSportsReport(env));}
async function read(env){try{const raw=await store(env)?.get?.(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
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
    const minute=new Date(controller?.scheduledTime||Date.now()).getUTCMinutes();
    if(minute%5===0)ctx?.waitUntil?.(scan(env).catch(()=>null));
    return base;
  }
};
export{STATUS_KEY,scan,read};
