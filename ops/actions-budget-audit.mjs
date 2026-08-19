import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const repo=process.env.BETPRO_REPO||path.resolve(here,'..');
const workflows=path.join(repo,'.github','workflows');
const stateDir=process.env.BETPRO_LOCAL_STATE_DIR||path.join(os.homedir(),'.betpro-ai-runtime');
const enforceZeroSchedules=String(process.env.BETPRO_ACTIONS_BUDGET_ENFORCE||'').trim()==='1';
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

function selfTriggerPath(name){return `.github/workflows/${name}`;}
function referencesOwnWorkflow(text,name){
  const own=selfTriggerPath(name);
  const hasPush=/^\s*push:\s*$/m.test(text);
  return hasPush&&text.includes(own);
}

const rows=[];
const automaticFollowUps=[];
const selfTriggeringWorkflows=[];
for(const name of fs.readdirSync(workflows).filter(x=>/\.ya?ml$/i.test(x)).sort()){
  const text=fs.readFileSync(path.join(workflows,name),'utf8');
  const crons=[...text.matchAll(/cron:\s*['\"]([^'\"]+)['\"]/g)].map(m=>m[1]);
  if(crons.length){
    const estimates=crons.map(cron=>({cron,runsPerDay:estimatedRunsPerDay(cron)}));
    rows.push({workflow:name,crons:estimates,estimatedRunsPerDay:estimates.reduce((sum,x)=>sum+(x.runsPerDay||0),0)});
  }
  if(/^\s*workflow_run:\s*$/m.test(text)) automaticFollowUps.push(name);
  if(referencesOwnWorkflow(text,name)) selfTriggeringWorkflows.push(name);
}
const total=rows.reduce((sum,row)=>sum+row.estimatedRunsPerDay,0);
const policyOk=rows.length===0;
const report={
  version:'betpro-actions-budget-audit-v3',
  generatedAt:new Date().toISOString(),
  scheduledWorkflows:rows.length,
  estimatedScheduledRunsPerDay:total,
  automaticWorkflowRunFollowUps:automaticFollowUps,
  selfTriggeringWorkflows,
  rows,
  policy:{
    cloudflarePrimary:true,
    githubActionsRole:'CI_MANUAL_RECOVERY_LOW_FREQUENCY_ONLY',
    scheduledRunsPerDayTarget:0,
    automaticFollowUpsTarget:0,
    selfTriggeringWorkflowsTarget:0,
    schedulePolicyOk:policyOk
  }
};
fs.writeFileSync(path.join(stateDir,'actions-budget.json'),JSON.stringify(report,null,2)+'\n');
console.log(`BETPRO_ACTIONS_BUDGET scheduledWorkflows=${rows.length} estimatedRunsPerDay=${total} workflowRunFollowUps=${automaticFollowUps.length} selfTriggers=${selfTriggeringWorkflows.length} schedulePolicyOk=${policyOk}`);
for(const row of rows) console.log(`SCHEDULED ${row.workflow} estimatedRunsPerDay=${row.estimatedRunsPerDay}`);
for(const name of automaticFollowUps) console.log(`AUTOMATIC_FOLLOW_UP ${name}`);
for(const name of selfTriggeringWorkflows) console.log(`SELF_TRIGGER ${name}`);
if(enforceZeroSchedules&&!policyOk){
  console.error('BETPRO_ACTIONS_BUDGET_POLICY_FAILED: GitHub Actions schedules are forbidden; Cloudflare owns recurring execution.');
  process.exit(2);
}
