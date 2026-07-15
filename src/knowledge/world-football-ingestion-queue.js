import { buildWorldIngestionPlan } from './world-football-ingestion-planner.js';

const PREFIX='betpro:knowledge:world-ingestion:';

function text(value){ return String(value??'').trim(); }
function nowIso(value){ const ms=Date.parse(value||''); return Number.isFinite(ms)?new Date(ms).toISOString():new Date().toISOString(); }
function taskId(task){ return `${text(task.targetKey)}:${text(task.domain)}`; }

export function buildPersistentIngestionQueue(input={}){
  const plan=buildWorldIngestionPlan(input);
  const createdAt=nowIso(input.now);
  const queue=plan.scheduled.map((task,index)=>({
    id:taskId(task),
    targetKey:task.targetKey,
    domain:task.domain,
    provider:task.provider,
    sourceRef:task.sourceRef,
    priority:task.priority,
    estimatedRequests:task.estimatedRequests,
    state:'QUEUED',
    attempts:0,
    createdAt,
    sequence:index+1,
    leaseUntil:null,
    lastError:null
  }));
  return {
    version:'world-football-ingestion-queue-v1',
    ready:plan.ready&&queue.length>0,
    queue,
    deferred:plan.deferred,
    budget:plan.budget,
    counts:{...plan.counts,queued:queue.length},
    safety:plan.safety
  };
}

export async function persistIngestionQueue(env={},input={}){
  if(!env.LIVE_KV||typeof env.LIVE_KV.get!=='function'||typeof env.LIVE_KV.put!=='function'){
    return {ok:false,persisted:false,blockers:['LIVE_KV_REQUIRED']};
  }
  const built=buildPersistentIngestionQueue(input);
  if(!built.ready) return {ok:false,persisted:false,queue:built,blockers:['NO_INGESTION_TASKS_READY']};
  const indexKey=`${PREFIX}index`;
  const existingRaw=await env.LIVE_KV.get(indexKey);
  let existing=[];
  try{ existing=existingRaw?JSON.parse(existingRaw):[]; }catch(_){ existing=[]; }
  const known=new Set(Array.isArray(existing)?existing:[]);
  const added=[];
  for(const task of built.queue){
    const key=`${PREFIX}task:${task.id}`;
    const current=await env.LIVE_KV.get(key);
    if(current) continue;
    await env.LIVE_KV.put(key,JSON.stringify(task));
    known.add(task.id);
    added.push(task.id);
  }
  const ids=[...known].sort();
  await env.LIVE_KV.put(indexKey,JSON.stringify(ids));
  const snapshot={createdAt:nowIso(input.now),budget:built.budget,counts:{...built.counts,added:added.length,totalIndexed:ids.length},deferred:built.deferred};
  await env.LIVE_KV.put(`${PREFIX}latest-plan`,JSON.stringify(snapshot));
  return {ok:true,persisted:true,added,indexKey,snapshot,safety:built.safety};
}

export async function leaseNextIngestionTask(env={},options={}){
  if(!env.LIVE_KV||typeof env.LIVE_KV.get!=='function'||typeof env.LIVE_KV.put!=='function') return {ok:false,blockers:['LIVE_KV_REQUIRED']};
  const raw=await env.LIVE_KV.get(`${PREFIX}index`);
  let ids=[];
  try{ ids=raw?JSON.parse(raw):[]; }catch(_){ ids=[]; }
  const now=Date.parse(options.now||new Date().toISOString());
  const leaseMs=Math.max(60000,Number(options.leaseMs)||300000);
  for(const id of Array.isArray(ids)?ids:[]){
    const key=`${PREFIX}task:${id}`;
    const taskRaw=await env.LIVE_KV.get(key);
    if(!taskRaw) continue;
    let task;
    try{ task=JSON.parse(taskRaw); }catch(_){ continue; }
    const leaseUntil=Date.parse(task.leaseUntil||'');
    if(task.state==='DONE'||(task.state==='LEASED'&&Number.isFinite(leaseUntil)&&leaseUntil>now)) continue;
    const leased={...task,state:'LEASED',attempts:(Number(task.attempts)||0)+1,leasedAt:new Date(now).toISOString(),leaseUntil:new Date(now+leaseMs).toISOString()};
    await env.LIVE_KV.put(key,JSON.stringify(leased));
    return {ok:true,leased:true,key,task:leased};
  }
  return {ok:true,leased:false,blockers:['NO_QUEUE_TASK_AVAILABLE']};
}

export default { buildPersistentIngestionQueue,persistIngestionQueue,leaseNextIngestionTask };
