const { replayClocks } = require('./as-of-replay-batch');
const { fingerprint } = require('./as-of-time-travel-replay');

const text=value=>String(value??'').trim();
const list=value=>Array.isArray(value)?value:[];

function eventIdOf(event={}){return text(event.eventId||event.fixtureId);}

function normalizeDimensions({events=[],targetsByEvent={},windowsMs,modelVersions=['current'],configVersions=['current']}={}){
  const models=list(modelVersions).length?list(modelVersions):['current'];
  const configs=list(configVersions).length?list(configVersions):['current'];
  const rows=[];
  let total=0;
  for(const event of list(events)){
    const eventId=eventIdOf(event);
    if(!eventId)continue;
    const targets=list(targetsByEvent?.[eventId]);
    if(!targets.length)continue;
    const clocks=replayClocks(event,windowsMs);
    if(!clocks.length)continue;
    const count=targets.length*clocks.length*models.length*configs.length;
    rows.push({event,eventId,targets,clocks,count,start:total,end:total+count});
    total+=count;
  }
  return{rows,total,modelVersions:models,configVersions:configs};
}

function countReplayTasks(input={}){return normalizeDimensions(input).total;}

function decodeLocalIndex(row,localIndex,modelVersions,configVersions){
  const configs=configVersions.length;
  const models=modelVersions.length;
  const perClock=row.targets.length*models*configs;
  const clockIndex=Math.floor(localIndex/perClock);
  let remainder=localIndex%perClock;
  const targetBlock=models*configs;
  const targetIndex=Math.floor(remainder/targetBlock);
  remainder%=targetBlock;
  const modelIndex=Math.floor(remainder/configs);
  const configIndex=remainder%configs;
  const task={
    event:row.event,
    target:row.targets[targetIndex],
    replayClock:row.clocks[clockIndex],
    modelVersion:modelVersions[modelIndex],
    configVersion:configVersions[configIndex]
  };
  return{...task,taskId:fingerprint(task)};
}

function replayTaskAtIndex(input={},index=0){
  const space=normalizeDimensions(input);
  const n=Math.floor(Number(index));
  if(!Number.isFinite(n)||n<0||n>=space.total)return null;
  const row=space.rows.find(item=>n>=item.start&&n<item.end);
  if(!row)return null;
  return decodeLocalIndex(row,n-row.start,space.modelVersions,space.configVersions);
}

function* iterateReplayTasks(input={},options={}){
  const space=normalizeDimensions(input);
  const shardCount=Math.max(1,Math.floor(Number(options.shardCount)||1));
  const shardIndex=Math.max(0,Math.min(shardCount-1,Math.floor(Number(options.shardIndex)||0)));
  const start=Math.max(0,Math.floor(Number(options.startIndex)||0));
  const endExclusive=Math.min(space.total,Number.isFinite(Number(options.endExclusive))?Math.max(start,Math.floor(Number(options.endExclusive))):space.total);
  const limit=Number.isFinite(Number(options.limit))?Math.max(0,Math.floor(Number(options.limit))):Infinity;
  let emitted=0;
  for(let globalIndex=start;globalIndex<endExclusive;globalIndex++){
    if(globalIndex%shardCount!==shardIndex)continue;
    if(emitted>=limit)break;
    const row=space.rows.find(item=>globalIndex>=item.start&&globalIndex<item.end);
    if(!row)continue;
    yield{globalIndex,...decodeLocalIndex(row,globalIndex-row.start,space.modelVersions,space.configVersions)};
    emitted+=1;
  }
}

function teamFocusedEvents(events=[],teamName=''){
  const needle=text(teamName).toLowerCase();
  if(!needle)return[];
  return list(events).filter(event=>[event.homeTeam,event.awayTeam,event.home,event.away].some(value=>text(value).toLowerCase()===needle));
}

function buildTeamReplayPlan({teamName,events=[],targetsByEvent={},windowsMs,modelVersions=['current'],configVersions=['current']}={}){
  const teamEvents=teamFocusedEvents(events,teamName);
  const input={events:teamEvents,targetsByEvent,windowsMs,modelVersions,configVersions};
  const evaluations=countReplayTasks(input);
  return{
    schemaVersion:1,
    teamName:text(teamName),
    historicalEvents:teamEvents.length,
    evaluations,
    materializesTasks:false,
    taskSpace:'lazy_indexed_v1',
    input
  };
}

module.exports={eventIdOf,normalizeDimensions,countReplayTasks,replayTaskAtIndex,iterateReplayTasks,teamFocusedEvents,buildTeamReplayPlan};
