import runtime from './live-prematch-entrypoint-v66.js';

export default{
  fetch(request,env,ctx){return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};
