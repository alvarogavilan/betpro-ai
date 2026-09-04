import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { indexFixtureRows, indexPlayerRows } from './private-football-directory.js';
import {
  ingestSeasonFixtures,
  ingestFixtureStatistics,
  ingestFixtureEvents,
  ingestFixtureLineups,
  ingestFixturePlayers,
  ingestFixtureInjuries,
  ingestLeaguePlayerPage,
  ingestRoster,
  ingestTransfers,
  readSeasonFixturePartition,
  PRIVATE_FOOTBALL_WAREHOUSE
} from './private-football-warehouse.js';

const MODEL='private-football-warehouse-backfill-v6';
const STATE_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}backfill:state`;
const CATALOG_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}catalog:competitions`;
const DEFAULT_MAX_REQUESTS_PER_CYCLE=4;
const TARGET_RECENT_SEASONS=10;
const MAX_TARGETS=30000;
const COVERAGE_AUDIT_BATCH=50;
const LANES=['season','detail','player','team'];
// Real API-Football v3 endpoint shapes (confirmed against this repo's own other correct call
// sites -- see PR description): /fixtures/statistics, /fixtures/lineups and /injuries are all
// used with a singular `fixture=<id>` query param elsewhere in this codebase
// (src/operations/live-radar-verified-scan.js, src/intelligence/api-football-current-team-news.js,
// src/intelligence/intelligence-evidence-join.js's fetchConfirmedAbsences). /fixtures/events and
// /fixtures/players are the two remaining per-fixture detail endpoints API-Football v3 documents
// with the same `fixture=<id>` shape; this repo had no prior call site for them (the bug this PR
// fixes called the wrong bulk `/fixtures?ids=` endpoint instead), so their shape is taken from
// API-Football's own published v3 documentation rather than a second in-repo confirmation --
// each ingest function below already tolerates an unexpected/empty shape via the existing
// `list()`/`object()` normalizers in private-football-warehouse.js, so a shape surprise degrades
// to an empty stored array rather than throwing.
const DETAIL_FIELDS=['statistics','events','lineups','players','injuries'];
const DETAIL_FIELD_PATH={statistics:'/fixtures/statistics',events:'/fixtures/events',lineups:'/fixtures/lineups',players:'/fixtures/players',injuries:'/injuries'};
const DETAIL_FIELD_INGEST={statistics:ingestFixtureStatistics,events:ingestFixtureEvents,lineups:ingestFixtureLineups,players:ingestFixturePlayers,injuries:ingestFixtureInjuries};
const ELITE_COMPETITIONS=new Set([
  'england|premier league','spain|la liga','italy|serie a','germany|bundesliga','france|ligue 1',
  'netherlands|eredivisie','portugal|primeira liga','belgium|jupiler pro league','scotland|premiership',
  'turkey|super lig','turkiye|super lig','brazil|serie a','argentina|liga profesional argentina',
  'usa|major league soccer','united states|major league soccer','mexico|liga mx','saudi-arabia|pro league',
  'saudi arabia|pro league','japan|j1 league','world|uefa champions league','world|uefa europa league',
  'world|uefa europa conference league'
]);

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function num(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function bool(value){return text(value).toLowerCase()==='true';}
function normalized(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function competitionKey(competition={}){return`${normalized(competition.country)}|${normalized(competition.name)}`;}
function eliteCompetition(competition={}){return ELITE_COMPETITIONS.has(competitionKey(competition));}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function boundedRequestBudget(value,fallback=DEFAULT_MAX_REQUESTS_PER_CYCLE){const n=Math.floor(Number(value));return Math.max(1,Math.min(12,Number.isFinite(n)?n:fallback));}
function maxRequests(env={}){return boundedRequestBudget(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE,DEFAULT_MAX_REQUESTS_PER_CYCLE);}
function enabled(env={}){return bool(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED);}
async function readJson(store,key,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,key,value){if(!store?.put)return false;await store.put(key,JSON.stringify(value));return true;}
function coverageScore(coverage={}){
  const fixtures=object(coverage.fixtures);
  return [fixtures.events,fixtures.lineups,fixtures.statistics_fixtures,fixtures.statistics_players,coverage.standings,coverage.players,coverage.injuries,coverage.odds,coverage.predictions].filter(Boolean).length;
}
function compactCatalog(rows=[]){
  return list(rows).map(row=>{
    const league=object(row.league),country=object(row.country);
    const seasons=list(row.seasons).map(season=>({year:num(season.year),start:text(season.start)||null,end:text(season.end)||null,current:season.current===true,coverage:object(season.coverage),coverageScore:coverageScore(season.coverage)})).filter(season=>season.year!==null);
    const competition={id:num(league.id),name:text(league.name)||null,type:text(league.type)||null,country:text(country.name)||null,countryCode:text(country.code)||null,seasons};
    return{...competition,elite:eliteCompetition(competition)};
  }).filter(item=>item.id!==null&&item.seasons.length);
}
function decorateTargetRecency(targets=[]){
  const byLeague=new Map();
  for(const target of list(targets)){const key=text(target.leagueId);if(!byLeague.has(key))byLeague.set(key,[]);byLeague.get(key).push(target);}
  const output=[];
  for(const rows of byLeague.values()){
    const seasons=[...new Set(rows.map(row=>Number(row.season)).filter(Number.isFinite))].sort((a,b)=>b-a),rank=new Map(seasons.map((season,index)=>[season,index]));
    for(const row of rows){const recencyRank=rank.get(Number(row.season))??999;output.push({...row,elite:row.elite===true||eliteCompetition({country:row.country,name:row.leagueName}),recencyRank,coreHistory:recencyRank<TARGET_RECENT_SEASONS});}
  }
  return output;
}
function prioritizeTargets(targets=[]){
  return decorateTargetRecency(targets).sort((a,b)=>Number(b.current)-Number(a.current)||Number(b.coreHistory)-Number(a.coreHistory)||Number(a.elite)-Number(b.elite)||Number(a.recencyRank)-Number(b.recencyRank)||Number(b.coverageScore)-Number(a.coverageScore)||Number(a.leagueId)-Number(b.leagueId));
}
function buildTargets(catalog=[]){
  const targets=[];
  for(const competition of list(catalog))for(const season of list(competition.seasons))targets.push({leagueId:competition.id,leagueName:competition.name,country:competition.country,season:season.year,current:season.current===true,coverage:season.coverage,coverageScore:Number(season.coverageScore||0),elite:competition.elite===true});
  return prioritizeTargets(targets).slice(0,MAX_TARGETS);
}
function statePolicy(){return{historyTargetSeasons:TARGET_RECENT_SEASONS,allAvailableSeasonsAfterTarget:true,globalCompetitionBreadth:true,nonElitePriority:true,currentSeasonFirst:true,dailyContinuity:true,liveLaneAlwaysHigherPriority:true,childTasksRetriedUntilPersisted:true,completionIncludesAllQueues:true};}
function targetMetricKey(target={}){return`${text(target.leagueId)}|${text(target.season)}`;}
function initialCoverageAudit(totalTargets=0){return{model:'private-football-warehouse-global-coverage-audit-v1',cursor:0,passes:0,totalTargets:Math.max(0,Number(totalTargets)||0),partitionCounts:{},auditedTargets:0,partitionsPresent:0,missingPartitions:0,fixtureRows:0,measurementComplete:false,completionPct:0,lastRunAt:null,lastCompleteAt:null};}
function coverageAuditSummary(audit={}){return{model:audit.model||'private-football-warehouse-global-coverage-audit-v1',totalTargets:Math.max(0,Number(audit.totalTargets)||0),auditedTargets:Math.max(0,Number(audit.auditedTargets)||0),partitionsPresent:Math.max(0,Number(audit.partitionsPresent)||0),missingPartitions:Math.max(0,Number(audit.missingPartitions)||0),fixtureRows:Math.max(0,Number(audit.fixtureRows)||0),completionPct:Math.max(0,Number(audit.completionPct)||0),measurementComplete:audit.measurementComplete===true,passes:Math.max(0,Number(audit.passes)||0),lastRunAt:audit.lastRunAt||null,lastCompleteAt:audit.lastCompleteAt||null};}
async function auditStoredSeasonCoverage(env,state={},nowMs=Date.now(),batchSize=COVERAGE_AUDIT_BATCH){
  const targets=list(state.targets),total=targets.length,existing=object(state.coverageAudit),validKeys=new Set(targets.map(targetMetricKey)),partitionCounts={};
  for(const [metricKey,value] of Object.entries(object(existing.partitionCounts)))if(validKeys.has(metricKey))partitionCounts[metricKey]=value===null?null:Math.max(0,Number(value)||0);
  if(!total)return initialCoverageAudit(0);
  const start=Math.max(0,Math.min(total-1,Number(existing.cursor)||0)),limit=Math.max(1,Math.min(200,Number(batchSize)||COVERAGE_AUDIT_BATCH)),slice=targets.slice(start,start+limit);
  const partitions=await Promise.all(slice.map(target=>readSeasonFixturePartition(env,target.leagueId,target.season)));
  for(let index=0;index<slice.length;index+=1){const partition=partitions[index],metricKey=targetMetricKey(slice[index]);partitionCounts[metricKey]=partition?Math.max(0,Number(partition.count??list(partition.items).length)||0):null;}
  const reachedEnd=start+slice.length>=total,passes=Math.max(0,Number(existing.passes)||0)+(reachedEnd?1:0),cursor=reachedEnd?0:start+slice.length,currentValues=targets.map(target=>partitionCounts[targetMetricKey(target)]).filter(value=>value!==undefined),present=currentValues.filter(value=>value!==null);
  return{model:'private-football-warehouse-global-coverage-audit-v1',cursor,passes,totalTargets:total,partitionCounts,auditedTargets:currentValues.length,partitionsPresent:present.length,missingPartitions:currentValues.filter(value=>value===null).length,fixtureRows:present.reduce((sum,value)=>sum+Math.max(0,Number(value)||0),0),measurementComplete:passes>0,completionPct:total>0?Math.round((currentValues.length/total)*10000)/100:0,lastRunAt:new Date(nowMs).toISOString(),lastCompleteAt:reachedEnd?new Date(nowMs).toISOString():(existing.lastCompleteAt||null)};
}

function initialState(targets=[],nowMs=Date.now()){
  return{model:MODEL,private:true,version:5,policy:statePolicy(),cursor:0,targets,totalTargets:targets.length,completedTargets:0,failedTargets:0,failedAttempts:0,requestsExecuted:0,lastRunAt:null,createdAt:new Date(nowMs).toISOString(),completedAt:null,complete:false,lastError:null,laneCursor:0,detailQueue:[],playerQueue:[],teamQueue:[],teamSeen:{},completed:{season:0,detail:0,player:0,team:0},coverageAudit:initialCoverageAudit(targets.length)};
}
function normalizeState(state={},targets=[]){
  const sourceTargets=list(state.targets).length?list(state.targets):targets,base=initialState(sourceTargets,Date.parse(state.createdAt||'')||Date.now()),cursor=Math.max(0,Math.min(sourceTargets.length,Number(state.cursor||0)));
  let normalizedTargets=sourceTargets;
  if(Number(state.version||0)<4){const done=sourceTargets.slice(0,cursor),pending=prioritizeTargets(sourceTargets.slice(cursor));normalizedTargets=[...done,...pending];}
  return{...base,...object(state),model:MODEL,version:5,policy:statePolicy(),cursor,targets:normalizedTargets,totalTargets:normalizedTargets.length,failedAttempts:Math.max(0,Number(state.failedAttempts??state.failedTargets)||0),detailQueue:list(state.detailQueue),playerQueue:list(state.playerQueue),teamQueue:list(state.teamQueue),teamSeen:object(state.teamSeen),completed:{...base.completed,...object(state.completed)},coverageAudit:{...initialCoverageAudit(normalizedTargets.length),...object(state.coverageAudit),totalTargets:normalizedTargets.length,partitionCounts:object(state?.coverageAudit?.partitionCounts)}};
}
function completedFixtureIds(rows=[]){const completed=new Set(['FT','AET','PEN']);return list(rows).filter(row=>completed.has(text(row?.fixture?.status?.short).toUpperCase())).map(row=>text(row?.fixture?.id)).filter(Boolean);}
function discoveredTeamIds(rows=[]){return[...new Set(list(rows).flatMap(row=>[text(row?.teams?.home?.id),text(row?.teams?.away?.id)]).filter(Boolean))];}
// One queue entry per real completed fixture (not a batch): each real fixture now legitimately
// costs up to DETAIL_FIELDS.length real HTTP requests (statistics/events/lineups/players/
// injuries each require their OWN per-fixture call -- see the DETAIL_FIELDS comment above), so
// `remaining` tracks exactly which of those real calls are still outstanding for this fixture.
// runDetailTask() below pops exactly one field off `remaining` per invocation, keeping the
// existing "one real HTTP call == one budget unit" discipline runSeasonTask/runPlayerTask/
// runTeamTask already follow, and letting partial per-fixture progress persist across cycles.
function enqueueSeasonChildren(state,target,rows=[]){
  const ids=completedFixtureIds(rows);
  for(const fixtureId of ids)state.detailQueue.push({fixtureId,remaining:[...DETAIL_FIELDS]});
  if(target?.coverage?.players===true)state.playerQueue.push({leagueId:target.leagueId,season:target.season,page:1});
  if(target.current===true){
    for(const rawTeamId of discoveredTeamIds(rows))for(const kind of ['squad','transfers']){
      const taskKey=`${kind}:${rawTeamId}`;if(state.teamSeen[taskKey])continue;state.teamSeen[taskKey]=true;state.teamQueue.push({kind,teamId:rawTeamId,season:target.season});
    }
  }
}
async function apiCall(env,path,params={},options={},returnPayload=false){
  const key=apiKey(env);if(!key){const error=new Error('API_FOOTBALL_KEY_REQUIRED');error.configuration=true;throw error;}
  const url=new URL(path,resolveApiFootballBaseUrl(env));for(const [name,value] of Object.entries(params))if(value!==null&&value!==undefined&&text(value)!=='')url.searchParams.set(name,text(value));
  // 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
  // exhausted mid-day): the primary warehouse/historical-coverage backfill lane -- fixtures,
  // statistics, lineups, players, transfers, none of it needed for today's pick -- tagged
  // 'backfill' and routed through api-football-backpressure.js's new lane-aware daily reservation.
  return (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:memoryStore(env),returnPayload,lane:'backfill'});
}
async function ensureCatalog(env,store,state,options,nowMs){
  const existing=await readJson(store,CATALOG_KEY,null);
  if(existing?.competitions?.length&&state?.targets?.length){const next=normalizeState(state);if(Number(state.version||0)<4)await writeJson(store,STATE_KEY,next);return{state:next,catalog:existing,requests:0};}
  const rows=await apiCall(env,'/leagues',{},options,false),competitions=compactCatalog(rows),targets=buildTargets(competitions);
  const catalog={model:MODEL,private:true,source:'api-football',fetchedAt:new Date(nowMs).toISOString(),policy:statePolicy(),competitions,count:competitions.length,targetCount:targets.length};await writeJson(store,CATALOG_KEY,catalog);
  const next=initialState(targets,nowMs);await writeJson(store,STATE_KEY,next);return{state:next,catalog,requests:1};
}
async function runSeasonTask(env,state,options){
  if(state.cursor>=state.targets.length)return{ran:false};
  const target=state.targets[state.cursor];
  const rows=await apiCall(env,'/fixtures',{league:target.leagueId,season:target.season,status:'FT-AET-PEN'},options,false);
  const [ingested,directory]=await Promise.all([
    ingestSeasonFixtures(env,rows,{leagueId:target.leagueId,season:target.season,source:'api-football-world-backfill-v4'}),
    indexFixtureRows(env,rows)
  ]);
  enqueueSeasonChildren(state,target,rows);state.cursor+=1;state.completedTargets+=1;state.completed.season+=1;
  return{ran:true,kind:'season',target,summary:{fixtures:Number(ingested.count||0),teams:Number(ingested.teams||0),detailFixturesAdded:completedFixtureIds(rows).length,directory}};
}
// Real per-fixture detail lane (fixes the historical bug documented at the top of this file):
// each invocation makes exactly ONE real HTTP call -- for the next outstanding field of the
// fixture at the head of the queue -- and routes its real response into that field's own
// existing ingestFixtureXxx() function from private-football-warehouse.js. A fixture is only
// dequeued once every field in DETAIL_FIELDS has been fetched; a field that throws (rate limit,
// transient provider error) is left at the front of `remaining` so the outer loop's existing
// deferFailedLane()/retry machinery requeues the WHOLE fixture behind other queued work without
// losing the fields already successfully ingested for it.
async function runDetailTask(env,state,options){
  const task=state.detailQueue[0];if(!task)return{ran:false};
  const remaining=list(task.remaining).length?list(task.remaining):[...DETAIL_FIELDS];
  const field=remaining[0];
  const rows=await apiCall(env,DETAIL_FIELD_PATH[field],{fixture:task.fixtureId},options,false);
  const ingested=await DETAIL_FIELD_INGEST[field](env,task.fixtureId,rows,{source:'api-football-fixture-detail-v1'});
  const nextRemaining=remaining.slice(1);
  if(nextRemaining.length)state.detailQueue[0]={...task,remaining:nextRemaining};
  else state.detailQueue.shift();
  if(!nextRemaining.length)state.completed.detail+=1;
  return{ran:true,kind:'detail',target:{fixtureId:task.fixtureId,field},summary:{field,rows:Array.isArray(rows)?rows.length:0,ingested,fixtureComplete:!nextRemaining.length}};
}
async function runPlayerTask(env,state,options){
  const task=state.playerQueue[0];if(!task)return{ran:false};
  const payload=await apiCall(env,'/players',{league:task.leagueId,season:task.season,page:task.page},options,true),rows=list(payload?.response),paging=object(payload?.paging);
  const [ingested,directory]=await Promise.all([
    ingestLeaguePlayerPage(env,rows,{leagueId:task.leagueId,season:task.season,source:'api-football-player-season-backfill-v1'}),
    indexPlayerRows(env,rows)
  ]),current=Number(paging.current||task.page||1),total=Math.max(current,Number(paging.total||current));
  if(current<total)state.playerQueue[0]={...task,page:current+1};else state.playerQueue.shift();state.completed.player+=1;
  return{ran:true,kind:'player',target:task,summary:{...ingested,page:current,totalPages:total,directory}};
}
async function runTeamTask(env,state,options){
  const task=state.teamQueue[0];if(!task)return{ran:false};
  if(task.kind==='squad'){
    const rows=await apiCall(env,'/players/squads',{team:task.teamId},options,false),record=object(rows[0]);
    const [ingested,directory]=await Promise.all([
      ingestRoster(env,{teamId:task.teamId,season:'current',team:record.team,players:list(record.players),source:'api-football-squad-backfill-v1'}),
      indexPlayerRows(env,list(record.players))
    ]);state.teamQueue.shift();state.completed.team+=1;return{ran:true,kind:'team-squad',target:task,summary:{...ingested,directory}};
  }
  const rows=await apiCall(env,'/transfers',{team:task.teamId},options,false),ingested=await ingestTransfers(env,task.teamId,rows,{source:'api-football-transfer-backfill-v1'});state.teamQueue.shift();state.completed.team+=1;return{ran:true,kind:'team-transfers',target:task,summary:ingested};
}
async function runLane(lane,env,state,options){if(lane==='season')return runSeasonTask(env,state,options);if(lane==='detail')return runDetailTask(env,state,options);if(lane==='player')return runPlayerTask(env,state,options);return runTeamTask(env,state,options);}
function deferFailedLane(state,lane,error,nowMs=Date.now()){
  const at=new Date(nowMs).toISOString(),message=text(error?.message||error),retryTask=task=>({...object(task),retry:{attempts:Math.max(0,Number(task?.retry?.attempts)||0)+1,lastError:message,at}});
  if(lane==='season'&&state.cursor<state.targets.length)state.targets[state.cursor]=retryTask(state.targets[state.cursor]);
  if(lane==='detail'&&state.detailQueue.length)state.detailQueue.push(retryTask(state.detailQueue.shift()));
  if(lane==='player'&&state.playerQueue.length)state.playerQueue.push(retryTask(state.playerQueue.shift()));
  if(lane==='team'&&state.teamQueue.length)state.teamQueue.push(retryTask(state.teamQueue.shift()));
  const laneIndex=LANES.indexOf(lane);if(laneIndex>=0)state.laneCursor=(laneIndex+1)%LANES.length;
  state.lastFailure={lane:lane||null,message,at};
}
async function runNextAvailableLane(env,state,options){
  for(let offset=0;offset<LANES.length;offset+=1){const index=(Number(state.laneCursor||0)+offset)%LANES.length,lane=LANES[index];try{const result=await runLane(lane,env,state,options);if(result.ran){state.laneCursor=(index+1)%LANES.length;return result;}}catch(error){error.backfillLane=lane;throw error;}}
  return{ran:false};
}

export async function runPrivateWarehouseBackfillStep(env={},options={}){
  if(!enabled(env))return{ok:true,skipped:true,reason:'PRIVATE_WAREHOUSE_BACKFILL_DISABLED',requests:0};
  const store=memoryStore(env);if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING',requests:0};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),budget=options.maxRequests===undefined?maxRequests(env):boundedRequestBudget(options.maxRequests,DEFAULT_MAX_REQUESTS_PER_CYCLE);let state=await readJson(store,STATE_KEY,null),requests=0;
  try{
    const ensured=await ensureCatalog(env,store,state,options,nowMs);state=ensured.state;requests+=ensured.requests;const completed=[];
    while(requests<budget){
      try{const result=await runNextAvailableLane(env,state,options);if(!result.ran)break;requests+=1;completed.push(result);state.lastError=null;}
      catch(error){requests+=1;state.failedAttempts=Math.max(0,Number(state.failedAttempts)||0)+1;deferFailedLane(state,text(error?.backfillLane),error,nowMs);state.lastError={message:text(error?.message||error),lane:text(error?.backfillLane)||null,at:new Date(nowMs).toISOString()};if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(text(error?.message)))break;}
    }
    state.coverageAudit=await auditStoredSeasonCoverage(env,state,nowMs,options.coverageAuditBatch||COVERAGE_AUDIT_BATCH);state.requestsExecuted=Number(state.requestsExecuted||0)+requests;state.lastRunAt=new Date(nowMs).toISOString();state.remainingTargets=Math.max(0,state.targets.length-state.cursor);state.pending={detail:state.detailQueue.length,player:state.playerQueue.length,team:state.teamQueue.length};state.pendingWork=state.remainingTargets+state.pending.detail+state.pending.player+state.pending.team;state.ingestionComplete=state.totalTargets>0&&state.remainingTargets===0&&state.pendingWork===0;state.complete=state.ingestionComplete&&state.coverageAudit.measurementComplete===true;if(state.complete&&!state.completedAt)state.completedAt=new Date(nowMs).toISOString();if(!state.complete)state.completedAt=null;await writeJson(store,STATE_KEY,state);
    return{ok:true,model:MODEL,private:true,policy:state.policy||statePolicy(),requests,budget,completed,progress:{complete:state.complete,completedAt:state.completedAt,completedTargets:state.completedTargets,failedAttempts:state.failedAttempts,totalTargets:state.totalTargets,remainingTargets:state.remainingTargets,pendingWork:state.pendingWork,cursor:state.cursor,pending:state.pending,completed:state.completed,coverageAudit:coverageAuditSummary(state.coverageAudit)},lastError:state.lastError};
  }catch(error){if(state){state.lastRunAt=new Date(nowMs).toISOString();state.lastError={message:text(error?.message||error),at:new Date(nowMs).toISOString()};await writeJson(store,STATE_KEY,state);}return{ok:false,model:MODEL,private:true,policy:statePolicy(),requests,error:text(error?.message||error),rateLimited:error?.rateLimited===true};}
}

export async function getPrivateWarehouseBackfillState(env={}){const store=memoryStore(env);if(!store)return{model:MODEL,available:false};return readJson(store,STATE_KEY,{model:MODEL,available:true,private:true,version:5,policy:statePolicy(),cursor:0,totalTargets:0,completedTargets:0,failedTargets:0,failedAttempts:0,complete:false});}
export{MODEL,STATE_KEY,CATALOG_KEY,DEFAULT_MAX_REQUESTS_PER_CYCLE,TARGET_RECENT_SEASONS,MAX_TARGETS,DETAIL_FIELDS,DETAIL_FIELD_PATH,COVERAGE_AUDIT_BATCH,LANES,targetMetricKey,initialCoverageAudit,coverageAuditSummary,auditStoredSeasonCoverage,deferFailedLane,ELITE_COMPETITIONS,eliteCompetition,prioritizeTargets,statePolicy,enabled,boundedRequestBudget,maxRequests,compactCatalog,buildTargets,completedFixtureIds,discoveredTeamIds};
export default{runPrivateWarehouseBackfillStep,getPrivateWarehouseBackfillState};