const {buildReplayContext,freezeReplayDecision,settleFrozenReplay,fingerprint}=require('./as-of-time-travel-replay');

const DEFAULT_WINDOWS_MS=[7*24*3600e3,72*3600e3,24*3600e3,6*3600e3,3600e3,15*60e3];
const text=v=>String(v??'').trim();
const number=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const timeMs=v=>{const n=Date.parse(v||'');return Number.isFinite(n)?n:null;};
const round=(v,d=4)=>{const n=Number(v);if(!Number.isFinite(n))return null;const p=10**d;return Math.round(n*p)/p;};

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
  return {taskId:task.taskId,eventId,event:task.event,replayClock:task.replayClock,target:task.target,modelVersion:task.modelVersion,configVersion:task.configVersion,contextFingerprint:context.contextFingerprint,decision:settled};
}

function isoDay(value){const ms=timeMs(value);return ms===null?null:new Date(ms).toISOString().slice(0,10);}
function isoMonth(value){const day=isoDay(value);return day?day.slice(0,7):null;}
function isoWeek(value){
  const ms=timeMs(value); if(ms===null)return null;
  const d=new Date(ms); d.setUTCHours(0,0,0,0);
  d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
  const yearStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));
  const week=Math.ceil((((d-yearStart)/86400000)+1)/7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2,'0')}`;
}

function rowProfitUnits(row={}){
  const d=row?.decision||{};
  if(text(d.action).toUpperCase()!=='PICK')return 0;
  const outcome=text(d?.settlement?.outcome).toUpperCase();
  const price=number(d?.quote?.price);
  if(!price||price<=1)return 0;
  if(outcome==='WON')return price-1;
  if(outcome==='LOST')return -1;
  if(outcome==='PUSH'||outcome==='VOID')return 0;
  return 0;
}

function rowStakeUnits(row={}){
  const d=row?.decision||{};
  const outcome=text(d?.settlement?.outcome).toUpperCase();
  const price=number(d?.quote?.price);
  return text(d.action).toUpperCase()==='PICK'&&price>1&&['WON','LOST','PUSH','VOID'].includes(outcome)?1:0;
}

function periodProfitability(rows=[],unitEuro=10){
  const unit=Math.max(0.01,Number(unitEuro)||10);
  const byDay={},byWeek={},byMonth={};
  for(const row of Array.isArray(rows)?rows:[]){
    const eventTime=row?.event?.kickoff||row?.event?.startTime||row?.event?.startsAt||row?.decision?.settlement?.settledAt;
    const keys={day:isoDay(eventTime),week:isoWeek(eventTime),month:isoMonth(eventTime)};
    const profit=rowProfitUnits(row),stake=rowStakeUnits(row);
    for(const [kind,key] of Object.entries(keys)){
      if(!key)continue;
      const bucket=kind==='day'?byDay:kind==='week'?byWeek:byMonth;
      bucket[key]??={picks:0,stakedUnits:0,profitUnits:0,profitEUR:0,roi:null};
      if(stake>0)bucket[key].picks+=1;
      bucket[key].stakedUnits+=stake;
      bucket[key].profitUnits+=profit;
    }
  }
  for(const bucket of [byDay,byWeek,byMonth]){
    for(const row of Object.values(bucket)){
      row.profitUnits=round(row.profitUnits);
      row.profitEUR=round(row.profitUnits*unit,2);
      row.roi=row.stakedUnits>0?round(row.profitUnits/row.stakedUnits):null;
    }
  }
  return {unitEuro:unit,byDay,byWeek,byMonth};
}

function aggregateReplayResults(rows=[],{unitEuro=10}={}){
  const out={evaluations:0,picks:0,noPicks:0,priced:0,unpriceable:0,won:0,lost:0,push:0,void:0,notSettleable:0,staked:0,profitUnits:0,profitEUR:0,unitEuro:Math.max(0.01,Number(unitEuro)||10),roi:null,yield:null,byMarket:{},byWindowHours:{},periods:null};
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
    const stake=rowStakeUnits(row),profit=rowProfitUnits(row);
    out.staked+=stake;
    out.profitUnits+=profit;
    const market=text(row?.target?.market)||'UNKNOWN';
    out.byMarket[market]??={evaluations:0,picks:0,won:0,lost:0,stakedUnits:0,profitUnits:0,profitEUR:0,roi:null};
    const m=out.byMarket[market];
    m.evaluations+=1;
    if(action==='PICK')m.picks+=1;
    if(outcome==='WON')m.won+=1;
    if(outcome==='LOST')m.lost+=1;
    m.stakedUnits+=stake;
    m.profitUnits+=profit;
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
  out.profitUnits=round(out.profitUnits);
  out.profitEUR=round(out.profitUnits*out.unitEuro,2);
  if(out.staked>0){out.roi=round(out.profitUnits/out.staked);out.yield=out.roi;}
  for(const m of Object.values(out.byMarket)){
    m.profitUnits=round(m.profitUnits);
    m.profitEUR=round(m.profitUnits*out.unitEuro,2);
    m.roi=m.stakedUnits>0?round(m.profitUnits/m.stakedUnits):null;
  }
  out.periods=periodProfitability(rows,out.unitEuro);
  return out;
}

async function runReplayShard({tasks=[],shardIndex=0,shardCount=1,maxTasks=1000,unitEuro=10,dependencies={}}={}){
  const selected=shardTasks(tasks,shardIndex,shardCount).slice(0,Math.max(1,Number(maxTasks)||1000));
  const rows=[];
  for(const task of selected)rows.push(await evaluateTask(task,dependencies));
  return {schemaVersion:2,shardIndex,shardCount,tasksEvaluated:rows.length,results:rows,aggregate:aggregateReplayResults(rows,{unitEuro})};
}

module.exports={DEFAULT_WINDOWS_MS,replayClocks,buildReplayTasks,shardTasks,evaluateTask,rowProfitUnits,rowStakeUnits,periodProfitability,aggregateReplayResults,runReplayShard};
