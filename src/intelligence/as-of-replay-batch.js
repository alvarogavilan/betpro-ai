const {buildReplayContext,freezeReplayDecision,settleFrozenReplay,fingerprint}=require('./as-of-time-travel-replay');

const DEFAULT_WINDOWS_MS=[7*24*3600e3,72*3600e3,24*3600e3,6*3600e3,3600e3,15*60e3];
const text=v=>String(v??'').trim();
const number=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const timeMs=v=>{const n=Date.parse(v||'');return Number.isFinite(n)?n:null;};

function replayClocks(event={},windowsMs=DEFAULT_WINDOWS_MS){
  const kickoff=timeMs(event.kickoff||event.startTime||event.startsAt);
  if(kickoff===null)return [];
  return [...new Set((Array.isArray(windowsMs)?windowsMs:DEFAULT_WINDOWS_MS).map(Number).filter(v=>Number.isFinite(v)&&v>=0).map(delta=>new Date(kickoff-delta).toISOString()))];
}

function buildReplayTasks({events=[],targetsByEvent={},windowsMs=DEFAULT_WINDOWS_MS,modelVersions=['current'],configVersions=['current']}={}){
  const tasks=[];
  for(const event of Array.isArray(events)?events:[]){
    const eventId=text(event.eventId||event.fixtureId);
    if(!eventId)continue;
    const targets=Array.isArray(targetsByEvent?.[eventId])?targetsByEvent[eventId]:[];
    for(const replayClock of replayClocks(event,windowsMs)){
      for(const target of targets){
        for(const modelVersion of modelVersions){
          for(const configVersion of configVersions){
            const task={event,target,replayClock,modelVersion,configVersion};
            tasks.push({...task,taskId:fingerprint(task)});
          }
        }
      }
    }
  }
  return tasks;
}

function shardTasks(tasks=[],shardIndex=0,shardCount=1){
  const count=Math.max(1,Math.floor(Number(shardCount)||1));
  const index=Math.max(0,Math.min(count-1,Math.floor(Number(shardIndex)||0)));
  return (Array.isArray(tasks)?tasks:[]).filter((_,i)=>i%count===index);
}

async function evaluateTask(task,{evidenceByEvent={},quotesByEvent={},decide,settleResultByEvent={}}={}){
  if(typeof decide!=='function')throw new Error('replay_decider_required');
  const eventId=text(task?.event?.eventId||task?.event?.fixtureId);
  const context=buildReplayContext({
    replayClock:task.replayClock,
    event:task.event,
    evidence:evidenceByEvent[eventId]||[],
    quotes:quotesByEvent[eventId]||[],
    target:task.target,
    modelVersion:task.modelVersion,
    configVersion:task.configVersion
  });
  const decision=await decide(context);
  const frozen=freezeReplayDecision(context,decision||{});
  const result=settleResultByEvent[eventId];
  const settled=result?settleFrozenReplay(frozen,result):frozen;
  return {taskId:task.taskId,eventId,replayClock:task.replayClock,target:task.target,modelVersion:task.modelVersion,configVersion:task.configVersion,contextFingerprint:context.contextFingerprint,decision:settled};
}

function aggregateReplayResults(rows=[]){
  const out={evaluations:0,picks:0,noPicks:0,priced:0,unpriceable:0,won:0,lost:0,push:0,void:0,notSettleable:0,staked:0,profitUnits:0,roi:null,yield:null,byMarket:{},byWindowHours:{}};
  for(const row of Array.isArray(rows)?rows:[]){
    out.evaluations+=1;
    const d=row?.decision||{};
    const action=text(d.action).toUpperCase();
    if(action==='PICK')out.picks+=1; else out.noPicks+=1;
    if(d.priceState==='PRICED')out.priced+=1; else out.unpriceable+=1;
    const outcome=text(d?.settlement?.outcome).toUpperCase();
    if(outcome==='WON')out.won+=1;
    if(outcome==='LOST')out.lost+=1;
    if(outcome==='PUSH')out.push+=1;
    if(outcome==='VOID')out.void+=1;
    if(outcome==='NOT_SETTLEABLE')out.notSettleable+=1;
    if(action==='PICK'&&['WON','LOST','PUSH','VOID'].includes(outcome)){
      const price=number(d?.quote?.price);
      if(price&&price>1){
        out.staked+=1;
        if(outcome==='WON')out.profitUnits+=price-1;
        if(outcome==='LOST')out.profitUnits-=1;
      }
    }
    const market=text(row?.target?.market)||'UNKNOWN';
    out.byMarket[market]??={evaluations:0,picks:0,won:0,lost:0,profitUnits:0};
    out.byMarket[market].evaluations+=1;
    if(action==='PICK')out.byMarket[market].picks+=1;
    if(outcome==='WON')out.byMarket[market].won+=1;
    if(outcome==='LOST')out.byMarket[market].lost+=1;
    if(action==='PICK'&&['WON','LOST'].includes(outcome)){
      const price=number(d?.quote?.price);
      if(price&&price>1)out.byMarket[market].profitUnits+=outcome==='WON'?price-1:-1;
    }
    const kickoff=timeMs(row?.event?.kickoff||row?.event?.startTime||row?.event?.startsAt);
    const replay=timeMs(row?.replayClock);
    if(kickoff!==null&&replay!==null){
      const hours=Math.round((kickoff-replay)/3600e3*100)/100;
      const key=String(hours);
      out.byWindowHours[key]??={evaluations:0,picks:0};
      out.byWindowHours[key].evaluations+=1;
      if(action==='PICK')out.byWindowHours[key].picks+=1;
    }
  }
  if(out.staked>0){out.roi=out.profitUnits/out.staked;out.yield=out.roi;}
  return out;
}

async function runReplayShard({tasks=[],shardIndex=0,shardCount=1,maxTasks=1000,dependencies={}}={}){
  const selected=shardTasks(tasks,shardIndex,shardCount).slice(0,Math.max(1,Number(maxTasks)||1000));
  const rows=[];
  for(const task of selected)rows.push(await evaluateTask(task,dependencies));
  return {schemaVersion:1,shardIndex,shardCount,tasksEvaluated:rows.length,results:rows,aggregate:aggregateReplayResults(rows)};
}

module.exports={DEFAULT_WINDOWS_MS,replayClocks,buildReplayTasks,shardTasks,evaluateTask,aggregateReplayResults,runReplayShard};
