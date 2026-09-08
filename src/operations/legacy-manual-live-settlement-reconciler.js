import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { resolveOfficialScoreOutcome, publishSettlementToTelegram, publishSettlementToX } from './automatic-shadow-settlement.js';
import { AUDIT_KEY_PREFIX } from '../runtime/live-candidate-manual-publish.js';

const API_BASE='https://v3.football.api-sports.io';
const RECON_PREFIX='betpro:legacy:manual-live:settlement:v2:';
const OLD_RECON_PREFIX='betpro:legacy:manual-live:settlement:v1:';
const LOOKBACK_MS=96*60*60*1000;
const TTL_SECONDS=60*60*24*365;
function text(value){return String(value??'').trim();}
function number(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function safeId(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(-180);}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value){await store.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});}
function successfulResults(audit={}){return list(audit.results).filter(item=>item?.ok===true&&item?.externalEffectsExecuted!==false);}
function auditTime(audit={}){const raw=text(audit.completedAt||audit.clickedAt);const ms=Date.parse(raw);return Number.isFinite(ms)?ms:null;}
function logicalAuditFingerprint(audit={}){const fixture=text(audit.fixtureId),market=normalize(audit.market),selection=normalize(audit.selection),line=audit.line??'none',period=normalize(audit.period||'live');return fixture&&market&&selection?safeId([fixture,market,selection,line,period].join(':')):'';}
function resultChannel(item={}){return text(item.channel).toLowerCase();}
function mergeLogicalAudits(entries=[]){
  const sorted=[...entries].sort((a,b)=>a.at-b.at),base=sorted[0]?.audit||{},byTelegram=new Map();let xResult=null;
  for(const entry of sorted){for(const result of successfulResults(entry.audit)){const channel=resultChannel(result);if(['free','premium'].includes(channel)&&!byTelegram.has(channel)&&result.messageId!==null&&result.messageId!==undefined)byTelegram.set(channel,{...result,channel});if(channel==='x'&&!xResult&&text(result.postId))xResult={...result,channel:'X'};}}
  const results=[...byTelegram.values(),...(xResult?[xResult]:[])],first=sorted[0],last=sorted[sorted.length-1];
  return{...base,status:results.length?'completed':base.status,completedAt:text(last?.audit?.completedAt||last?.audit?.clickedAt||base.completedAt),clickedAt:text(first?.audit?.clickedAt||base.clickedAt),results,xPostId:text(xResult?.postId)||null,logicalAuditFingerprint:logicalAuditFingerprint(base),sourceAuditKeys:sorted.map(item=>item.key)};
}
function originalX(audit={}){const direct=text(audit.xPostId);if(direct)return{sent:true,ok:true,postId:direct};const result=successfulResults(audit).find(item=>text(item.channel).toUpperCase()==='X'&&text(item.postId));return result?{sent:true,ok:true,postId:text(result.postId),publishedAt:result.publishedAt||audit.completedAt||null}:null;}
function originalTelegram(audit={}){return successfulResults(audit).filter(item=>['free','premium'].includes(text(item.channel).toLowerCase())&&item.messageId!==null&&item.messageId!==undefined).map(item=>({ok:true,channel:text(item.channel).toLowerCase(),messageId:item.messageId,chatId:item.chatId??null,publishedAt:audit.completedAt||null}));}
function mergeTelegramDeliveries(existing=[],incoming=[]){const byChannel=new Map();for(const item of [...list(existing),...list(incoming)]){const channel=text(item.channel).toLowerCase();if(!channel||byChannel.has(channel))continue;byChannel.set(channel,item);}return[...byChannel.values()];}
function enrichRecordPublicationEvidence(record={},audit={}){const telegram=originalTelegram(audit),x=originalX(audit),existingTelegram=list(record?.telegram?.deliveries),deliveries=mergeTelegramDeliveries(existingTelegram,telegram),existingX=object(record.x),chosenX=text(existingX.postId)?existingX:x;return{...record,telegram:{...object(record.telegram),sent:deliveries.length>0||record?.telegram?.sent===true,deliveries},x:chosenX||{sent:false},xPostId:text(chosenX?.postId||record.xPostId)||null,manualPublication:{...object(record.manualPublication),auditKeys:list(audit.sourceAuditKeys),linkedAt:record?.manualPublication?.linkedAt||audit.completedAt||audit.clickedAt||null}};}
async function officialFixture(env,fixtureId,options={}){
  const key=text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);if(!key)return{ok:false,error:'API_FOOTBALL_KEY_REQUIRED'};
  const base=resolveApiFootballBaseUrl(env,text(env.BETPRO_API_FOOTBALL_BASE_URL)||API_BASE),requestRows=options.requestRows||requestApiFootballRows;
  let rows;try{rows=await requestRows({url:`${base}/fixtures?id=${encodeURIComponent(fixtureId)}`,headers:{'x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:env?.LIVE_KV,lane:'settlement'});}catch(error){return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE',detail:text(error?.message||error)};}
  const row=rows?.[0];if(!row)return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE'};
  const status=text(row?.fixture?.status?.short).toUpperCase();if(!['FT','AET','PEN'].includes(status))return{ok:false,error:'EVENT_NOT_FINISHED',status};
  const home=number(row?.goals?.home),away=number(row?.goals?.away);if(home===null||away===null)return{ok:false,error:'FINAL_SCORE_REQUIRED'};
  return{ok:true,status,home,away,homeTeam:text(row?.teams?.home?.name)||'Local',awayTeam:text(row?.teams?.away?.name)||'Visitante',competition:text(row?.league?.name),kickoff:text(row?.fixture?.date),source:'api-football',observedAt:new Date(options.nowMs??Date.now()).toISOString()};
}
function syntheticRecord(logicalKey,audit={},official={},recordIdOverride=''){
  const telegram=originalTelegram(audit),x=originalX(audit),recordId=text(recordIdOverride)||`legacy-manual-${safeId(logicalKey)}`;
  return{recordId,fixtureId:text(audit.fixtureId),market:text(audit.market),selection:text(audit.selection),line:audit.line??'',odds:number(audit?.bet365?.price),observedAt:text(audit?.bet365?.timestamp),state:'SETTLED_LEGACY_RECONCILIATION',publication:{homeTeam:official.homeTeam,awayTeam:official.awayTeam,competition:official.competition,kickoff:official.kickoff,market:text(audit.market),selection:text(audit.selection),line:audit.line??'',period:text(audit.period||'live'),odds:number(audit?.bet365?.price),bookmaker:'Bet365',live:true,status:'LIVE'},telegram:{sent:telegram.length>0,deliveries:telegram},x:x||{sent:false},xPostId:x?.postId||null,manualPublication:{auditKeys:list(audit.sourceAuditKeys),action:audit.action,linkedAt:audit.completedAt||audit.clickedAt||null},externalEffectsExecuted:true};
}
async function markSourceAudits(store,sourceAuditKeys=[],legacySettlement={}){for(const key of sourceAuditKeys){const audit=await readJson(store,key);if(audit)await writeJson(store,key,{...audit,legacySettlement});}}
export async function collectLogicalLegacyCandidates(store,nowMs=Date.now()){
  const listed=await store.list({prefix:AUDIT_KEY_PREFIX,limit:1000}),groups=new Map();
  for(const item of listed?.keys||[]){const audit=await readJson(store,item.name);if(!audit||!['completed','partial_failure'].includes(text(audit.status)))continue;const at=auditTime(audit);if(at===null||nowMs-at<0||nowMs-at>LOOKBACK_MS)continue;if(!text(audit.fixtureId)||!text(audit.market)||!text(audit.selection)||number(audit?.bet365?.price)===null)continue;if(!successfulResults(audit).length)continue;const logicalKey=logicalAuditFingerprint(audit);if(!logicalKey)continue;const existing=groups.get(logicalKey)||[];existing.push({key:item.name,audit,at});groups.set(logicalKey,existing);}
  return [...groups.entries()].map(([logicalKey,entries])=>({logicalKey,entries,audit:mergeLogicalAudits(entries),at:Math.min(...entries.map(item=>item.at))})).sort((a,b)=>a.at-b.at);
}
async function legacyV1State(store,candidate={}){for(const entry of candidate.entries||[]){const receipt=entry?.audit?.legacySettlement;if(!receipt||typeof receipt!=='object')continue;const reconKey=text(receipt.reconKey);if(reconKey&&reconKey.startsWith(OLD_RECON_PREFIX)){const state=await readJson(store,reconKey);if(state)return{state,receipt,reconKey,auditKey:entry.key};}if(receipt.completed===true&&text(receipt.recordId))return{state:{version:1,completed:true,recordId:text(receipt.recordId),publication:{telegram:{completed:receipt.telegramCompleted===true},x:{completed:receipt.xCompleted===true,postId:receipt.xResultPostId||null,replyToPostId:receipt.xReplyToPostId||null}}},receipt,reconKey:null,auditKey:entry.key};}return null;}
export async function runLegacyManualLiveSettlementReconciliation(env={},options={}){
  const store=env?.LIVE_KV;if(!store?.list||!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),candidates=await collectLogicalLegacyCandidates(store,nowMs),pending=[],alreadyCompleted=[],migratedFromV1=[];
  for(const candidate of candidates){const reconKey=`${RECON_PREFIX}${candidate.logicalKey}`;let previous=await readJson(store,reconKey);if(!previous){const legacy=await legacyV1State(store,candidate);if(legacy?.state){const old=legacy.state,record=old.record?enrichRecordPublicationEvidence(old.record,candidate.audit):null;previous={...old,version:2,logicalKey:candidate.logicalKey,auditKeys:list(candidate.audit.sourceAuditKeys),record:record||old.record||null,migratedFromV1:true,migratedFromReconKey:legacy.reconKey||null,migratedAt:new Date(nowMs).toISOString()};await writeJson(store,reconKey,previous);migratedFromV1.push(candidate.logicalKey);}}
    if(previous?.completed===true)alreadyCompleted.push({candidate,reconKey,previous});else pending.push({candidate,reconKey,previous});}
  const results=[],limit=Math.max(1,Math.min(5,Number(options.limit||3)));
  for(const work of pending.slice(0,limit)){
    const {candidate,reconKey,previous}=work,audit=candidate.audit;let official=previous?.official||null,resolved=previous?.resolved||null,record=previous?.record?enrichRecordPublicationEvidence(previous.record,audit):null;
    if(!official||!resolved||!record){official=await officialFixture(env,audit.fixtureId,{...options,nowMs});if(!official.ok){results.push({logicalKey:candidate.logicalKey,auditKeys:list(audit.sourceAuditKeys),ok:false,blocker:official.error});continue;}record=syntheticRecord(candidate.logicalKey,audit,official,previous?.recordId);resolved=resolveOfficialScoreOutcome(record,official.home,official.away);if(!resolved.ok){results.push({logicalKey:candidate.logicalKey,auditKeys:list(audit.sourceAuditKeys),ok:false,blocker:resolved.blocker});continue;}await writeJson(store,reconKey,{version:2,completed:false,logicalKey:candidate.logicalKey,auditKeys:list(audit.sourceAuditKeys),recordId:record.recordId,official,resolved,record,createdAt:new Date(nowMs).toISOString(),migratedFromV1:previous?.migratedFromV1===true});}else await writeJson(store,reconKey,{...previous,record,auditKeys:list(audit.sourceAuditKeys)});
    const telegram=await publishSettlementToTelegram(env,record,resolved,{...options,at:nowMs}).catch(error=>({ok:false,completed:false,error:text(error?.message||error)}));
    const x=await publishSettlementToX(env,record,resolved,{...options,at:nowMs}).catch(error=>({ok:false,completed:false,error:text(error?.message||error)}));
    const completed=telegram.completed===true&&x.completed===true,updatedAt=new Date(nowMs).toISOString(),updated={version:2,completed,logicalKey:candidate.logicalKey,auditKeys:list(audit.sourceAuditKeys),recordId:record.recordId,official,resolved,record,publication:{telegram,x},updatedAt,migratedFromV1:previous?.migratedFromV1===true};await writeJson(store,reconKey,updated);
    const legacySettlement={reconKey,logicalKey:candidate.logicalKey,recordId:record.recordId,outcome:resolved.outcome,score:resolved.score,completed,telegramCompleted:telegram.completed===true,xCompleted:x.completed===true,xResultPostId:x.postId||null,xReplyToPostId:x.replyToPostId||null,duplicateSourceAudits:Math.max(0,list(audit.sourceAuditKeys).length-1),updatedAt};await markSourceAudits(store,audit.sourceAuditKeys,legacySettlement);
    results.push({logicalKey:candidate.logicalKey,auditKeys:list(audit.sourceAuditKeys),recordId:record.recordId,ok:true,completed,outcome:resolved.outcome,score:resolved.score,telegram,x});
  }
  return{ok:true,version:2,lookbackHours:96,sourceAudits:candidates.reduce((sum,item)=>sum+item.entries.length,0),logicalCandidates:candidates.length,duplicatesCollapsed:candidates.reduce((sum,item)=>sum+Math.max(0,item.entries.length-1),0),migratedFromV1:migratedFromV1.length,alreadyCompleted:alreadyCompleted.length,pending:pending.length,attempted:results.length,completed:results.filter(item=>item.completed).length,results,safety:{logicalPickIdempotency:true,v1DeliveryReceiptsMigrated:true,completedItemsDoNotConsumeAttemptLimit:true,oneSettlementPerLogicalPickAndChannel:true,originalPublicationEvidenceRequired:true,officialFinalResultRequired:true,unsupportedMarketsFailClosed:true,noFabricatedPublication:true,automaticBetting:false,payments:false}};
}
export{officialFixture,syntheticRecord,logicalAuditFingerprint,mergeLogicalAudits,legacyV1State,RECON_PREFIX,OLD_RECON_PREFIX,LOOKBACK_MS};
export default{runLegacyManualLiveSettlementReconciliation};
