import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const repo=process.env.BETPRO_REPO||path.resolve(here,'..');
const workflows=path.join(repo,'.github','workflows');
const stateDir=process.env.BETPRO_LOCAL_STATE_DIR||path.join(os.homedir(),'.betpro-ai-runtime');
fs.mkdirSync(stateDir,{recursive:true});

function estimatedRunsPerDay(cron){
  const fields=String(cron).trim().split(/\s+/);
  if(fields.length!==5)return null;
  const [minute,hour]=fields;
  let minutesPerHour=null;
  if(/^\*\/\d+$/.test(minute)) minutesPerHour=60/Number(minute.slice(2));
  else if(minute==='*') minutesPerHour=60;
  else if(/^\d+(,\d+)*$/.test(minute)) minutesPerHour=minute.split(',').length;
  if(minutesPerHour===null)return null;
  let hoursPerDay=null;
  if(hour==='*') hoursPerDay=24;
  else if(/^\*\/\d+$/.test(hour)) hoursPerDay=24/Number(hour.slice(2));
  else if(/^\d+(,\d+)*$/.test(hour)) hoursPerDay=hour.split(',').length;
  if(hoursPerDay===null)return null;
  return Math.round(minutesPerHour*hoursPerDay*100)/100;
}

const rows=[];
for(const name of fs.readdirSync(workflows).filter(x=>/\.ya?ml$/i.test(x)).sort()){
  const text=fs.readFileSync(path.join(workflows,name),'utf8');
  const crons=[...text.matchAll(/cron:\s*['\"]([^'\"]+)['\"]/g)].map(m=>m[1]);
  if(!crons.length)continue;
  const estimates=crons.map(cron=>({cron,runsPerDay:estimatedRunsPerDay(cron)}));
  rows.push({workflow:name,crons:estimates,estimatedRunsPerDay:estimates.reduce((sum,x)=>sum+(x.runsPerDay||0),0)});
}
const total=rows.reduce((sum,row)=>sum+row.estimatedRunsPerDay,0);
const report={version:'betpro-actions-budget-audit-v1',generatedAt:new Date().toISOString(),scheduledWorkflows:rows.length,estimatedScheduledRunsPerDay:total,rows,policy:{cloudflarePrimary:true,githubActionsRole:'CI_MANUAL_RECOVERY_LOW_FREQUENCY_ONLY',warningRunsPerDay:24}};
fs.writeFileSync(path.join(stateDir,'actions-budget.json'),JSON.stringify(report,null,2)+'\n');
console.log(`BETPRO_ACTIONS_BUDGET scheduledWorkflows=${rows.length} estimatedRunsPerDay=${total}`);
for(const row of rows.filter(x=>x.estimatedRunsPerDay>24)) console.log(`WARNING ${row.workflow} estimatedRunsPerDay=${row.estimatedRunsPerDay}`);
