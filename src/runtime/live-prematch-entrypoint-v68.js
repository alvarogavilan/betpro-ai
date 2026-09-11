import runtime from './live-prematch-entrypoint-v67.js';
import {repairCloneCoveredRateLimitStall} from '../operations/manual-prematch-rate-limit-progress.js';

export default{
  fetch(request,env,ctx){return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    const repair=Promise.resolve(base).catch(()=>null).then(()=>repairCloneCoveredRateLimitStall(env,Date.now())).catch(()=>null);
    if(ctx?.waitUntil){ctx.waitUntil(repair);return base;}
    return repair;
  }
};
