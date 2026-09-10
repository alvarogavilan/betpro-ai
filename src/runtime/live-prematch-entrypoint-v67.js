import runtime from './live-prematch-entrypoint-v66.js';
import {sendRapidSportsDiagnostic} from '../operations/rapid-sports-telegram-diagnostic.js';

export default{
  fetch(request,env,ctx){return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    ctx?.waitUntil?.(new Promise(resolve=>setTimeout(resolve,2500)).then(()=>sendRapidSportsDiagnostic(env,{nowMs:Date.now()})).catch(()=>null));
    return base;
  }
};
