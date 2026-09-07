const { iterateReplayTasks, countReplayTasks } = require('./mass-replay-task-space');
const { evaluateTask, rowProfitUnits, rowStakeUnits } = require('./as-of-replay-batch');

const PREFIX='mass-replay-experiment:v1:';
const text=v=>String(v??'').trim();
const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
function keyFor(experimentId,shardIndex){const id=text(experimentId);if(!id)throw new Error('MASS_REPLAY_EXPERIMENT_ID_REQUIRED');return`${PREFIX}${id}:shard:${Math.max(0,Math.floor(Number(shardIndex)||0))}`;}
async function readCheckpoint(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeCheckpoint(store,key,value){if(!store?.put)throw new Error('MASS_REPLAY_STORE_REQUIRED');await store.put(key,JSON.stringify(value));}
function initialTotals(){return{evaluations:0,picks:0,noPicks:0,priced:0,unpriceable:0,won:0,lost:0,push:0,void:0,stakedUnits:0,profitUnits:0};}
function addRow(totals,row){
  const out={...totals};const d=object(row?.decision),action=text(d.action).toUpperCase(),outcome=text(d?.settlement?.outcome).toUpperCase();
  out.evaluations+=1;if(action==='PICK')out.picks+=1;else out.noPicks+=1;
  if(d.priceState==='PRICED')out.priced+=1;else out.unpriceable+=1;
  if(outcome==='WON')out.won+=1;if(outcome==='LOST')out.lost+=1;if(outcome==='PUSH')out.push+=1;if(outcome==='VOID')out.void+=1;
  out.stakedUnits+=rowStakeUnits(row);out.profitUnits=Math.round((out.profitUnits+rowProfitUnits(row))*1e6)/1e6;return out;
}
async function runMassReplayChunk({experimentId,input={},dependencies={},store,shardIndex=0,shardCount=1,maxEvaluations=1000}={}){
  if(!store?.get||!store?.put)throw new Error('MASS_REPLAY_STORE_REQUIRED');
  const count=Math.max(1,Math.floor(Number(shardCount)||1)),index=Math.max(0,Math.min(count-1,Math.floor(Number(shardIndex)||0))),limit=Math.max(1,Math.floor(Number(maxEvaluations)||1000));
  const key=keyFor(experimentId,index),existing=await readCheckpoint(store,key),startIndex=Math.max(0,Number(existing?.nextGlobalIndex)||0),totals={...initialTotals(),...object(existing?.totals)};
  let nextGlobalIndex=startIndex,processed=0,lastTaskId=existing?.lastTaskId||null;
  for(const task of iterateReplayTasks(input,{shardIndex:index,shardCount:count,startIndex,limit})){
    const row=await evaluateTask(task,dependencies);Object.assign(totals,addRow(totals,row));processed+=1;nextGlobalIndex=task.globalIndex+1;lastTaskId=task.taskId;
  }
  const totalSpace=countReplayTasks(input),complete=nextGlobalIndex>=totalSpace||processed===0;
  const checkpoint={schemaVersion:1,experimentId:text(experimentId),shardIndex:index,shardCount:count,totalSpace,nextGlobalIndex,lastTaskId,processedThisChunk:processed,totals,complete,updatedAt:new Date().toISOString()};
  await writeCheckpoint(store,key,checkpoint);return checkpoint;
}
module.exports={PREFIX,keyFor,initialTotals,addRow,runMassReplayChunk};
