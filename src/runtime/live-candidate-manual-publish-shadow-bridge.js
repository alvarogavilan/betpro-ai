import { handleManualLivePublishCallback, manualCandidateKey } from './live-candidate-manual-publish.js';
import { persistCeoManualOverrideShadowRecord } from '../operations/shadow-pick-ledger.js';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl=60*60*24*365){await store?.put?.(key,JSON.stringify(value),{expirationTtl:ttl});}
function callbackParts(payload={}){const raw=text(payload?.callback_query?.data),parts=raw.split(':');return parts.length===4&&parts[0]==='ceopub'?{action:parts[1],id:parts[2]}:null;}
function successfulResults(audit={}){return list(audit.results).filter(item=>item?.ok===true&&item?.externalEffectsExecuted!==false);}
function publicationMetadata(audit={}){
  const telegram=successfulResults(audit).filter(item=>['free','premium'].includes(text(item.channel).toLowerCase())).map(item=>({ok:true,channel:text(item.channel).toLowerCase(),messageId:item.messageId??null,chatId:item.chatId??null,chatIdSource:item.chatIdSource??null,tokenSource:item.tokenSource??null,publishedAt:audit.completedAt||null}));
  const xResult=successfulResults(audit).find(item=>text(item.channel).toUpperCase()==='X'&&text(item.postId))||null;
  return{telegram,x:xResult?{ok:true,sent:true,postId:text(xResult.postId),url:text(xResult.url)||`https://x.com/i/web/status/${text(xResult.postId)}`,publishedAt:xResult.publishedAt||audit.completedAt||null}:null};
}
function shadowInput(stored={},audit={}){
  return{
    fixtureId:audit.fixtureId||stored.fixtureId,homeTeam:stored.homeTeam,awayTeam:stored.awayTeam,competition:stored.competition,division:stored.division,kickoff:stored.kickoff,
    market:audit.market||stored.market,selection:audit.selection||stored.selection,line:audit.line??stored.line,period:audit.period||stored.period||'live',minute:stored.minute,scoreline:stored.scoreline,
    bet365:{price:audit?.bet365?.price??stored?.bet365?.price,timestamp:audit?.bet365?.timestamp??stored?.bet365?.timestamp,ageSeconds:audit?.bet365?.ageSeconds??stored?.bet365?.ageSeconds},
    modelProbability:stored.modelProbability,impliedProbability:stored.impliedProbability,edge:stored.edge,expectedValue:stored.expectedValue,
    stats:stored.stats,liveIncidents:stored.liveIncidents,historicalEvidence:stored.historicalEvidence,sportsEvidence:stored.sportsEvidence,marketEvidence:stored.marketEvidence,fixtureDetails:stored.fixtureDetails,
    checks:audit.automaticChecks||stored.checks,passedFilters:audit.automaticPassedFilters||stored.passedFilters,failedFilters:audit.automaticFailedFilters||stored.failedFilters,pendingFilters:audit.automaticPendingFilters||stored.pendingFilters,
    automaticGate:audit.automatedGate||{passed:stored.previewGatePassed===true,blocker:stored.blocker||null},blocker:audit?.automatedGate?.blocker||stored.blocker||null,
    destinations:list(audit.destinations),approvedAt:audit.clickedAt||audit.completedAt||new Date().toISOString(),snapshotAt:audit.snapshotAt||stored.snapshotAt,evidenceReference:`manual-live:${audit.fixtureId||stored.fixtureId}:${audit.snapshotAt||stored.snapshotAt||audit.clickedAt||''}`,
    reason:'Aprobación manual del CEO desde el dossier LIVE; se conserva el resultado del comité automático y la evidencia original.'
  };
}
export async function reconcileManualLivePublicationToShadow(env={},payload={},responseBody={}){
  const parts=callbackParts(payload),store=env?.LIVE_KV;if(!parts||!store?.get||!store?.put)return{ok:false,skipped:true,reason:'BRIDGE_PREREQUISITES_MISSING'};
  if(['d','r'].includes(parts.action))return{ok:true,skipped:true,reason:'NON_PUBLICATION_ACTION'};
  const auditKey=text(responseBody?.auditKey);if(!auditKey)return{ok:false,skipped:true,reason:'PUBLICATION_AUDIT_KEY_REQUIRED'};
  const [audit,stored]=await Promise.all([readJson(store,auditKey),readJson(store,manualCandidateKey(parts.id))]);
  if(!audit||!stored)return{ok:false,skipped:true,reason:!audit?'PUBLICATION_AUDIT_NOT_FOUND':'MANUAL_CANDIDATE_NOT_FOUND'};
  const delivered=successfulResults(audit);if(!delivered.length)return{ok:true,skipped:true,reason:'NO_SUCCESSFUL_ORIGINAL_PUBLICATION'};
  const persisted=await persistCeoManualOverrideShadowRecord(env,shadowInput(stored,audit));
  if(!persisted?.ok||!persisted?.record||!persisted?.key)return{ok:false,reason:'SHADOW_MANUAL_OVERRIDE_PERSIST_FAILED',blockers:persisted?.blockers||[]};
  const metadata=publicationMetadata(audit),now=new Date().toISOString(),record=persisted.record;
  const updated={...record,externalEffectsExecuted:true,publicationDelivery:{telegram:metadata.telegram,x:metadata.x,sourceAuditKey:auditKey,linkedAt:now},telegram:{...(record.telegram||{}),sent:metadata.telegram.length>0,deliveries:metadata.telegram},x:metadata.x?{sent:true,...metadata.x}:{...(record.x||{}),sent:false},xPostId:metadata.x?.postId||record.xPostId||null,manualPublication:{auditKey,action:parts.action,linkedAt:now,x:metadata.x},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'CEO_MANUAL_PUBLICATION_LINKED_TO_SHADOW',at:now,auditKey,channels:delivered.map(item=>text(item.channel)),xPostId:metadata.x?.postId||null,externalEffectsExecuted:true}]};
  await store.put(persisted.key,JSON.stringify(updated));
  await store.put('betpro:shadow:picks:latest',JSON.stringify({key:persisted.key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state,humanReviewDecision:'APPROVE',approvalMode:'CEO_MANUAL_OVERRIDE',decidedAt:updated.humanReviewDecision?.decidedAt||null}));
  await writeJson(store,auditKey,{...audit,shadowBridge:{ok:true,recordId:updated.recordId,key:persisted.key,linkedAt:now,xPostId:metadata.x?.postId||null,telegramMessageIds:metadata.telegram.map(item=>item.messageId).filter(value=>value!==null)}});
  return{ok:true,recordId:updated.recordId,key:persisted.key,xPostId:metadata.x?.postId||null,telegramDeliveries:metadata.telegram.length};
}
export async function handleManualLivePublishCallbackWithShadowBridge(request,env={},options={}){
  let payload=null;try{payload=await request.clone().json();}catch{}
  const response=await handleManualLivePublishCallback(request,env,options);
  let body=null;try{body=await response.clone().json();}catch{}
  if(payload&&body?.auditKey)await reconcileManualLivePublicationToShadow(env,payload,body).catch(()=>undefined);
  return response;
}
export default{handleManualLivePublishCallbackWithShadowBridge,reconcileManualLivePublicationToShadow};
