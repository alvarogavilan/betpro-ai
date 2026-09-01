import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { resolveOfficialScoreOutcome, publishSettlementToTelegram, publishSettlementToX } from './automatic-shadow-settlement.js';
import { AUDIT_KEY_PREFIX } from '../runtime/live-candidate-manual-publish.js';

const API_BASE='https://v3.football.api-sports.io';
const RECON_PREFIX='betpro:legacy:manual-live:settlement:v1:';
const LOOKBACK_MS=96*60*60*1000;
const TTL_SECONDS=60*60*24*365;
function text(value){return String(value??'').trim();}
function number(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function safeId(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(-180);}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value){await store.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});}
function successfulResults(audit={}){return list(audit.results).filter(item=>item?.ok===true&&item?.externalEffectsExecuted!==false);}
function originalX(audit={}){const direct=text(audit.xPostId);if(direct)return{sent:true,ok:true,postId:direct};const result=successfulResults(audit).find(item=>text(item.channel).toUpperCase()==='X'&&text(item.postId));return result?{sent:true,ok:true,postId:text(result.postId),publishedAt:result.publishedAt||audit.completedAt||null}:null;}
function originalTelegram(audit={}){return successfulResults(audit).filter(item=>['free','premium'].includes(text(item.channel).toLowerCase())&&item.messageId!==null&&item.messageId!==undefined).map(item=>({ok:true,channel:text(item.channel).toLowerCase(),messageId:item.messageId,chatId:item.chatId??null,publishedAt:audit.completedAt||null}));}
function auditTime(audit={}){const raw=text(audit.completedAt||audit.clickedAt);const ms=Date.parse(raw);return Number.isFinite(ms)?ms:null;}
async function officialFixture(env,fixtureId,options={}){
  const key=text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);if(!key)return{ok:false,error:'API_FOOTBALL_KEY_REQUIRED'};
  const base=resolveApiFootballBaseUrl(env,text(env.BETPRO_API_FOOTBALL_BASE_URL)||API_BASE),requestRows=options.requestRows||requestApiFootballRows;
  let rows;try{rows=await requestRows({url:`${base}/fixtures?id=${encodeURIComponent(fixtureId)}`,headers:{'x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:env?.LIVE_KV});}catch(error){return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE',detail:text(error?.message||error)};}
  const row=rows?.[0];if(!row)return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE'};
  const status=text(row?.fixture?.status?.short).toUpperCase();if(!['FT','AET','PEN'].includes(status))return{ok:false,error:'EVENT_NOT_FINISHED',status};
  const home=number(row?.goals?.home),away=number(row?.goals?.away);if(home===null||away===null)return{ok:false,error:'FINAL_SCORE_REQUIRED'};
  return{ok:true,status,home,away,homeTeam:text(row?.teams?.home?.name)||'Local',awayTeam:text(row?.teams?.away?.name)||'Visitante',competition:text(row?.league?.name),kickoff:text(row?.fixture?.date),source:'api-football',observedAt:new Date(options.nowMs??Date.now()).toISOString()};
}
function syntheticRecord(auditKey,audit={},official={}){
  const telegram=originalTelegram(audit),x=originalX(audit),recordId=`legacy-manual-${safeId(auditKey)}`;
  return{recordId,fixtureId:text(audit.fixtureId),market:text(audit.market),selection:text(audit.selection),line:audit.line??'',odds:number(audit?.bet365?.price),observedAt:text(audit?.bet365?.timestamp),state:'SETTLED_LEGACY_RECONCILIATION',publication:{homeTeam:official.homeTeam,awayTeam:official.awayTeam,competition:official.competition,kickoff:official.kickoff,market:text(audit.market),selection:text(audit.selection),line:audit.line??'',period:text(audit.period||'live'),odds:number(audit?.bet365?.price),bookmaker:'Bet365',live:true,status:'LIVE'},telegram:{sent:telegram.length>0,deliveries:telegram},x:x||{sent:false},xPostId:x?.postId||null,manualPublication:{auditKey,action:audit.action,linkedAt:audit.completedAt||audit.clickedAt||null},externalEffectsExecuted:true};
}
export async function runLegacyManualLiveSettlementReconciliation(env={},options={}){
  const store=env?.LIVE_KV;if(!store?.list||!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),listed=await store.list({prefix:AUDIT_KEY_PREFIX,limit:1000}),candidates=[];
  for(const item of listed?.keys||[]){const audit=await readJson(store,item.name);if(!audit||!['completed','partial_failure'].includes(text(audit.status)))continue;const at=auditTime(audit);if(at===null||nowMs-at<0||nowMs-at>LOOKBACK_MS)continue;if(!text(audit.fixtureId)||!text(audit.market)||!text(audit.selection)||number(audit?.bet365?.price)===null)continue;if(!successfulResults(audit).length)continue;candidates.push({key:item.name,audit,at});}
  candidates.sort((a,b)=>a.at-b.at);
  const results=[];
  for(const candidate of candidates.slice(0,Math.max(1,Math.min(5,Number(options.limit||3))))){
    const reconKey=`${RECON_PREFIX}${safeId(candidate.key)}`,previous=await readJson(store,reconKey);if(previous?.completed===true){results.push({auditKey:candidate.key,ok:true,duplicate:true,completed:true,recordId:previous.recordId});continue;}
    let official=previous?.official||null,resolved=previous?.resolved||null,record=previous?.record||null;
    if(!official||!resolved||!record){official=await officialFixture(env,candidate.audit.fixtureId,{...options,nowMs});if(!official.ok){results.push({auditKey:candidate.key,ok:false,blocker:official.error});continue;}record=syntheticRecord(candidate.key,candidate.audit,official);resolved=resolveOfficialScoreOutcome(record,official.home,official.away);if(!resolved.ok){results.push({auditKey:candidate.key,ok:false,blocker:resolved.blocker});continue;}await writeJson(store,reconKey,{version:1,completed:false,auditKey:candidate.key,recordId:record.recordId,official,resolved,record,createdAt:new Date(nowMs).toISOString()});}
    const telegram=await publishSettlementToTelegram(env,record,resolved,{...options,at:nowMs}).catch(error=>({ok:false,completed:false,error:text(error?.message||error)}));
    const x=await publishSettlementToX(env,record,resolved,{...options,at:nowMs}).catch(error=>({ok:false,completed:false,error:text(error?.message||error)}));
    const completed=telegram.completed===true&&x.completed===true,updated={version:1,completed,auditKey:candidate.key,recordId:record.recordId,official,resolved,record,publication:{telegram,x},updatedAt:new Date(nowMs).toISOString()};await writeJson(store,reconKey,updated);
    await writeJson(store,candidate.key,{...candidate.audit,legacySettlement:{reconKey,recordId:record.recordId,outcome:resolved.outcome,score:resolved.score,completed,telegramCompleted:telegram.completed===true,xCompleted:x.completed===true,xResultPostId:x.postId||null,xReplyToPostId:x.replyToPostId||null,updatedAt:updated.updatedAt}});
    results.push({auditKey:candidate.key,recordId:record.recordId,ok:true,completed,outcome:resolved.outcome,score:resolved.score,telegram,x});
  }
  return{ok:true,lookbackHours:96,candidates:candidates.length,attempted:results.length,completed:results.filter(item=>item.completed).length,results,safety:{originalPublicationEvidenceRequired:true,officialFinalResultRequired:true,unsupportedMarketsFailClosed:true,noFabricatedPublication:true,automaticBetting:false,payments:false}};
}
export{officialFixture,syntheticRecord,RECON_PREFIX,LOOKBACK_MS};
export default{runLegacyManualLiveSettlementReconciliation};
