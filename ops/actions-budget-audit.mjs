import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const repo=process.env.BETPRO_REPO||path.resolve(here,'..');
const workflows=path.join(repo,'.github','workflows');
const stateDir=process.env.BETPRO_LOCAL_STATE_DIR||path.join(os.homedir(),'.betpro-ai-runtime');
const enforceActionsBudget=String(process.env.BETPRO_ACTIONS_BUDGET_ENFORCE||'').trim()==='1';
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
function retentionDays(text){
  return [...text.matchAll(/retention-days:\s*(\d+)/g)].map(match=>Number(match[1])).filter(Number.isFinite);
}
function manualDispatch(text){return /^\s*workflow_dispatch:\s*(?:$|\{)/m.test(text);}
function duplicateCancellationEnabled(text){return /^\s*cancel-in-progress:\s*true\s*$/m.test(text);}
function policyMarker(text,name){
  const pattern=new RegExp(`^\\s*#\\s*${name}=([^\\n]+)$`,'m');
  const match=text.match(pattern);
  return match?String(match[1]).trim():null;
}
function runners(text){return [...text.matchAll(/^\s*runs-on:\s*([^\n#]+).*$/gm)].map(match=>String(match[1]).trim().replace(/^['"]|['"]$/g,''));}

const rows=[];
const automaticFollowUps=[];
const selfTriggeringWorkflows=[];
const longArtifactRetention=[];
const intentionalLongArtifactRetention=[];
const manualDuplicateRiskWorkflows=[];
const intentionalNonCancelableWorkflows=[];
const runnerCounts={};
const runnerWorkflows={};
for(const name of fs.readdirSync(workflows).filter(x=>/\.ya?ml$/i.test(x)).sort()){
  const text=fs.readFileSync(path.join(workflows,name),'utf8');
  const crons=[...text.matchAll(/cron:\s*['\"]([^'\"]+)['\"]/g)].map(m=>m[1]);
  if(crons.length){
    const estimates=crons.map(cron=>({cron,runsPerDay:estimatedRunsPerDay(cron)}));
    rows.push({workflow:name,crons:estimates,estimatedRunsPerDay:estimates.reduce((sum,x)=>sum+(x.runsPerDay||0),0)});
  }
  if(/^\s*workflow_run:\s*$/m.test(text)) automaticFollowUps.push(name);
  if(referencesOwnWorkflow(text,name)) selfTriggeringWorkflows.push(name);

  for(const runner of runners(text)){
    runnerCounts[runner]=(runnerCounts[runner]||0)+1;
    if(!runnerWorkflows[runner])runnerWorkflows[runner]=[];
    if(!runnerWorkflows[runner].includes(name))runnerWorkflows[runner].push(name);
  }

  const nonCancelReason=policyMarker(text,'BETPRO_ACTIONS_ALLOW_NONCANCEL_REASON');
  const longRetentionReason=policyMarker(text,'BETPRO_ACTIONS_ALLOW_LONG_RETENTION_REASON');
  const retentions=retentionDays(text);
  const maxRetention=retentions.length?Math.max(...retentions):0;
  if(maxRetention>7){
    const row={workflow:name,maxRetentionDays:maxRetention,reason:longRetentionReason};
    if(longRetentionReason) intentionalLongArtifactRetention.push(row);
    else longArtifactRetention.push(row);
  }
  if(manualDispatch(text)&&!duplicateCancellationEnabled(text)){
    if(nonCancelReason) intentionalNonCancelableWorkflows.push({workflow:name,reason:nonCancelReason});
    else manualDuplicateRiskWorkflows.push(name);
  }
}
const total=rows.reduce((sum,row)=>sum+row.estimatedRunsPerDay,0);
const policyOk=
  rows.length===0&&
  automaticFollowUps.length===0&&
  selfTriggeringWorkflows.length===0&&
  longArtifactRetention.length===0&&
  manualDuplicateRiskWorkflows.length===0;
const report={
  version:'betpro-actions-budget-audit-v8',
  generatedAt:new Date().toISOString(),
  scheduledWorkflows:rows.length,
  estimatedScheduledRunsPerDay:total,
  automaticWorkflowRunFollowUps:automaticFollowUps,
  selfTriggeringWorkflows,
  longArtifactRetention,
  intentionalLongArtifactRetention,
  manualDuplicateRiskWorkflows,
  intentionalNonCancelableWorkflows,
  runnerMix:{counts:runnerCounts,workflows:runnerWorkflows},
  rows,
  policy:{
    cloudflarePrimary:true,
    githubActionsRole:'CI_MANUAL_RECOVERY_LOW_FREQUENCY_ONLY',
    scheduledRunsPerDayTarget:0,
    automaticFollowUpsTarget:0,
    selfTriggeringWorkflowsTarget:0,
    unmarkedLongRetentionTarget:0,
    unmarkedManualDuplicateRiskTarget:0,
    preferredArtifactRetentionDays:7,
    lightweightRunnerPreference:'ubuntu-slim',
    heavyRunnerPreference:'ubuntu-latest',
    selfHostedEligibleMacPreferredWhenAvailable:true,
    exceptionMarkersRequireReason:true,
    policyOk
  }
};
fs.writeFileSync(path.join(stateDir,'actions-budget.json'),JSON.stringify(report,null,2)+'\n');
console.log(`BETPRO_ACTIONS_BUDGET scheduledWorkflows=${rows.length} estimatedRunsPerDay=${total} workflowRunFollowUps=${automaticFollowUps.length} selfTriggers=${selfTriggeringWorkflows.length} longRetention=${longArtifactRetention.length} manualDuplicateRisk=${manualDuplicateRiskWorkflows.length} slimJobs=${runnerCounts['ubuntu-slim']||0} standardLinuxJobs=${runnerCounts['ubuntu-latest']||0} policyOk=${policyOk}`);
for(const row of rows) console.log(`SCHEDULED ${row.workflow} estimatedRunsPerDay=${row.estimatedRunsPerDay}`);
for(const name of automaticFollowUps) console.log(`AUTOMATIC_FOLLOW_UP ${name}`);
for(const name of selfTriggeringWorkflows) console.log(`SELF_TRIGGER ${name}`);
for(const row of longArtifactRetention) console.log(`LONG_ARTIFACT_RETENTION ${row.workflow} days=${row.maxRetentionDays}`);
for(const row of intentionalLongArtifactRetention) console.log(`INTENTIONAL_LONG_RETENTION ${row.workflow} days=${row.maxRetentionDays} reason=${row.reason}`);
for(const name of manualDuplicateRiskWorkflows) console.log(`MANUAL_DUPLICATE_RISK ${name}`);
for(const row of intentionalNonCancelableWorkflows) console.log(`INTENTIONAL_NONCANCEL ${row.workflow} reason=${row.reason}`);
for(const [runner,count] of Object.entries(runnerCounts).sort()) console.log(`RUNNER_MIX ${runner} jobs=${count}`);
if(enforceActionsBudget&&!policyOk){
  console.error('BETPRO_ACTIONS_BUDGET_POLICY_FAILED: recurring schedules, workflow_run chains, self-triggering workflow edits, unmarked long artifact retention, and unmarked duplicate-prone manual workflows are forbidden. Cloudflare owns recurring execution; GitHub is explicit CI/manual recovery only.');
  process.exit(2);
}
