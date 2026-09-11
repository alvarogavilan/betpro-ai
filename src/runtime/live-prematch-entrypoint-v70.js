import runtime from './live-prematch-entrypoint-v69.js';
import {runBet365AllSportsLiveRotation,readBet365AllSportsLiveRotationStatus} from '../operations/bet365-all-sports-live-rotator.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}

export default{
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/bet365-all-sports-live'){
      const status=await readBet365AllSportsLiveRotationStatus(env).catch(()=>null);
      return json(status?{ok:true,status}:{ok:false,reason:'NO_ALL_SPORTS_LIVE_ROTATION_YET'},status?200:404);
    }
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    const cron=String(controller?.cron||'');
    if(cron!=='3,8,13,18,23,28,33,38,43,48,53,58 * * * *')return base;
    const rotation=runBet365AllSportsLiveRotation(env,{nowMs:controller?.scheduledTime||Date.now(),limit:8}).catch(()=>null);
    if(ctx?.waitUntil){ctx.waitUntil(Promise.resolve(base).catch(()=>null));ctx.waitUntil(rotation);return;}
    return Promise.allSettled([base,rotation]);
  }
};
