import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base=(process.env.BETPRO_WORKER_BASE_URL||'https://betpro-ai-os-dev.k8mwkbp68y.workers.dev').replace(/\/$/,'');
const token=String(process.env.BETPRO_ADMIN_TOKEN||'').trim();
const root=process.env.BETPRO_LOCAL_STATE_DIR||path.join(os.homedir(),'.betpro-ai-runtime');
fs.mkdirSync(root,{recursive:true});

async function get(name,url,{admin=false}={}){
  const headers={accept:'application/json'};
  if(admin&&token) headers['x-admin-token']=token;
  const started=Date.now();
  try{
    const response=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});
    let body=null;
    try{body=await response.json();}catch{}
    return {name,ok:response.ok,httpStatus:response.status,durationMs:Date.now()-started,body};
  }catch(error){
    return {name,ok:false,httpStatus:0,durationMs:Date.now()-started,error:String(error?.message||error),body:null};
  }
}

const checks=[
  get('pickStatus',`${base}/api/operations/pick-status`),
  get('xStatus',`${base}/api/marketing/x/status`),
  get('productionAudit',`${base}/live/production-audit`),
];
if(token) checks.push(get('liveMatchingDiagnostics',`${base}/api/admin/live/radar/matching-diagnostics`,{admin:true}));

const results=await Promise.all(checks);
const payload={
  version:'betpro-local-observer-v1',
  generatedAt:new Date().toISOString(),
  baseUrl:base,
  adminDiagnosticsEnabled:Boolean(token),
  health:results.every(item=>item.ok)?'ok':'degraded',
  checks:results,
  policy:{
    providerExecution:false,
    candidateMutation:false,
    telegramSend:false,
    xPublish:false,
    betting:false,
    payments:false,
    role:'LOCAL_ZERO_ACTIONS_OBSERVABILITY'
  }
};
const tmp=path.join(root,'production-status.json.tmp');
const target=path.join(root,'production-status.json');
fs.writeFileSync(tmp,JSON.stringify(payload,null,2)+'\n');
fs.renameSync(tmp,target);
console.log(`BETPRO_LOCAL_OBSERVER health=${payload.health} checks=${results.length} file=${target}`);
