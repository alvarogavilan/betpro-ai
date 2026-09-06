import { handleManualLivePublishCallback, manualCandidateKey } from './live-candidate-manual-publish.js';
import { persistCeoManualOverrideShadowRecord } from '../operations/shadow-pick-ledger.js';
import { wrapManualCallbackFetch, reconcileManualCallbackKeyboard } from './live-candidate-manual-publish-button-ux.js';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function hmac(secret,payload){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(text(secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return[...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,12);}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl=60*60*24*365){await store?.put?.(key,JSON.stringify(value),{expirationTtl:ttl});}
function callbackParts(payload={}){const raw=text(payload?.callback_query?.data),parts=raw.split(':');return parts.length===4&&parts[0]==='ceopub'?{action:parts[1],id:parts[2],signature:parts[3]}:null;}
function destinations(action){return action==='g'?['free']:action==='p'?['premium']:action==='x'?['x']:action==='a'?['free','premium','x']:[];}
function privateChatAllowed(env={},payload={}){const chatId=text(payload?.callback_query?.message?.chat?.id);if(!chatId)return false;const keys=['BETPRO_PRIVATE_REVIEW_CHAT_ID','BETPRO_PRIVATE_TELEGRAM_CHAT_ID','BETPRO_TELEGRAM_PRIVATE_CHAT_ID','PRIVATE_CHAT_ID','BETPRO_TELEGRAM_CHAT_ID','TELEGRAM_CHAT_ID'];return keys.map(key=>text(env?.[key])).filter(Boolean).includes(chatId);}
async function callbackAuthenticated(env={},payload={}){const parts=callbackParts(payload);if(!parts||!text(env.BETPRO_ADMIN_TOKEN)||!privateChatAllowed(env,payload))return false;try{return sameText(parts.signature,await hmac(env.BETPRO_ADMIN_TOKEN,`${parts.action}:${parts.id}`));}catch{return false;}}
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
async function persistPrePublicationDecision(env={},payload={}){const parts=callbackParts(payload),store=env?.LIVE_KV;if(!parts||!store?.get||!store?.put||!['p','g','x','a','d'].includes(parts.action))return{ok:true,skipped:true,reason:'NO_DECISION_ACTION'};if(!(await callbackAuthenticated(env,payload)))return{ok:false,skipped:true,reason:'UNAUTHENTICATED_CALLBACK'};const stored=await readJson(store,manualCandidateKey(parts.id)),shadowKey=text(stored?.shadowRecordKey);if(!stored||!shadowKey)return{ok:true,skipped:true,reason:'NO_LINKED_PENDING_SHADOW'};const record=await readJson(store,shadowKey);if(!record)return{ok:false,skipped:true,reason:'LINKED_SHADOW_NOT_FOUND'};if(text(stored.shadowRecordId)&&text(record.recordId)!==text(stored.shadowRecordId))return{ok:false,skipped:true,reason:'LINKED_SHADOW_ID_MISMATCH'};const at=new Date().toISOString();if(parts.action==='d'){
    if(record.state==='SHADOW_REJECTED')return{ok:true,skipped:true,idempotent:true,key:shadowKey,record};
    if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW')return{ok:false,skipped:true,reason:'LINKED_SHADOW_NOT_PENDING'};
    const decision={decision:'REJECT',reviewer:'CEO',approvalMode:'CEO_MANUAL_REVIEW',decidedAt:at,manualCandidateId:parts.id,externalEffectsExecuted:false};
    const updated={...record,state:'SHADOW_REJECTED',humanReviewRequired:false,humanReviewApproved:false,humanReviewDecision:decision,approvalRequest:null,auditTrail:[...list(record.auditTrail),{event:'CEO_MANUAL_REJECTED',at,manualCandidateId:parts.id,externalEffectsExecuted:false}]};
    await store.put(shadowKey,JSON.stringify(updated));await store.put('betpro:shadow:picks:latest',JSON.stringify({key:shadowKey,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state,humanReviewDecision:'REJECT',decidedAt:at}));return{ok:true,key:shadowKey,record:updated,decisionPersisted:true};
  }
  if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW'&&record.state!=='SHADOW_APPROVED')return{ok:false,skipped:true,reason:'LINKED_SHADOW_NOT_PENDING'};
  const targetDestinations=destinations(parts.action),existing=object(record.approvalRequest);if(existing.manualCandidateId===parts.id&&existing.action===parts.action)return{ok:true,key:shadowKey,record,idempotent:true,decisionPersisted:true};
  const approvalRequest={decision:'APPROVE',status:'REQUESTED_PRE_PUBLICATION',reviewer:'CEO',approvalMode:'CEO_MANUAL_OVERRIDE',action:parts.action,destinations:targetDestinations,requestedAt:at,manualCandidateId:parts.id,externalEffectsExecuted:false};
  const updated={...record,approvalRequest,auditTrail:[...list(record.auditTrail),{event:'CEO_APPROVAL_CLICK_PERSISTED_BEFORE_PUBLICATION',at,manualCandidateId:parts.id,action:parts.action,destinations:targetDestinations,externalEffectsExecuted:false}]};
  await store.put(shadowKey,JSON.stringify(updated));return{ok:true,key:shadowKey,record:updated,decisionPersisted:true};}
async function linkPublicationToExistingShadow(store,shadowKey,stored,audit,auditKey){const record=await readJson(store,shadowKey);if(!record)return null;if(text(stored.shadowRecordId)&&text(record.recordId)!==text(stored.shadowRecordId))return null;const delivered=successfulResults(audit);if(!delivered.length)return null;const metadata=publicationMetadata(audit),now=new Date().toISOString(),decidedAt=text(record?.approvalRequest?.requestedAt||audit.clickedAt||audit.completedAt||now),decision={decision:'APPROVE',reviewer:'CEO',approvalMode:'CEO_MANUAL_OVERRIDE',reason:'Aprobación manual del CEO desde el dossier LIVE tras revalidación exacta.',decidedAt,destinations:list(audit.destinations),automaticGate:{passed:audit?.automatedGate?.passed===true,blocker:text(audit?.automatedGate?.blocker)||null},automaticChecks:list(audit.automaticChecks),externalEffectsExecuted:false};const updated={...record,state:'SHADOW_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:decision,approvalRequest:{...object(record.approvalRequest),status:'COMPLETED',completedAt:now,externalEffectsExecuted:true},externalEffectsExecuted:true,publicationDelivery:{telegram:metadata.telegram,x:metadata.x,sourceAuditKey:auditKey,linkedAt:now},telegram:{...object(record.telegram),sent:metadata.telegram.length>0||record?.telegram?.sent===true,deliveries:[...list(record?.telegram?.deliveries),...metadata.telegram]},x:metadata.x?{sent:true,...metadata.x}:{...object(record.x),sent:record?.x?.sent===true},xPostId:metadata.x?.postId||record.xPostId||null,manualPublication:{auditKey,action:text(audit.action),linkedAt:now,x:metadata.x},auditTrail:[...list(record.auditTrail),{event:'CEO_MANUAL_PUBLICATION_LINKED_TO_EXISTING_SHADOW',at:now,auditKey,channels:delivered.map(item=>text(item.channel)),xPostId:metadata.x?.postId||null,externalEffectsExecuted:true}]};await store.put(shadowKey,JSON.stringify(updated));await store.put('betpro:shadow:picks:latest',JSON.stringify({key:shadowKey,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state,humanReviewDecision:'APPROVE',approvalMode:'CEO_MANUAL_OVERRIDE',decidedAt}));return{key:shadowKey,record:updated,metadata};}
export async function reconcileManualLivePublicationToShadow(env={},payload={},responseBody={}){
  const parts=callbackParts(payload),store=env?.LIVE_KV;if(!parts||!store?.get||!store?.put)return{ok:false,skipped:true,reason:'BRIDGE_PREREQUISITES_MISSING'};
  if(['d','r'].includes(parts.action))return{ok:true,skipped:true,reason:'NON_PUBLICATION_ACTION'};
  const auditKey=text(responseBody?.auditKey);if(!auditKey)return{ok:false,skipped:true,reason:'PUBLICATION_AUDIT_KEY_REQUIRED'};
  const [audit,stored]=await Promise.all([readJson(store,auditKey),readJson(store,manualCandidateKey(parts.id))]);
  if(!audit||!stored)return{ok:false,skipped:true,reason:!audit?'PUBLICATION_AUDIT_NOT_FOUND':'MANUAL_CANDIDATE_NOT_FOUND'};
  const delivered=successfulResults(audit);if(!delivered.length)return{ok:true,skipped:true,reason:'NO_SUCCESSFUL_ORIGINAL_PUBLICATION'};
  const linkedKey=text(stored.shadowRecordKey);if(linkedKey){const linked=await linkPublicationToExistingShadow(store,linkedKey,stored,audit,auditKey);if(linked){await writeJson(store,auditKey,{...audit,shadowBridge:{ok:true,recordId:linked.record.recordId,key:linked.key,linkedAt:new Date().toISOString(),samePendingRecord:true,xPostId:linked.metadata.x?.postId||null,telegramMessageIds:linked.metadata.telegram.map(item=>item.messageId).filter(value=>value!==null)}});return{ok:true,recordId:linked.record.recordId,key:linked.key,samePendingRecord:true,xPostId:linked.metadata.x?.postId||null,telegramDeliveries:linked.metadata.telegram.length};}}
  const persisted=await persistCeoManualOverrideShadowRecord(env,shadowInput(stored,audit));
  if(!persisted?.ok||!persisted?.record||!persisted?.key)return{ok:false,reason:'SHADOW_MANUAL_OVERRIDE_PERSIST_FAILED',blockers:persisted?.blockers||[]};
  const metadata=publicationMetadata(audit),now=new Date().toISOString(),record=persisted.record;
  const updated={...record,externalEffectsExecuted:true,publicationDelivery:{telegram:metadata.telegram,x:metadata.x,sourceAuditKey:auditKey,linkedAt:now},telegram:{...(record.telegram||{}),sent:metadata.telegram.length>0,deliveries:metadata.telegram},x:metadata.x?{sent:true,...metadata.x}:{...(record.x||{}),sent:false},xPostId:metadata.x?.postId||record.xPostId||null,manualPublication:{auditKey,action:parts.action,linkedAt:now,x:metadata.x},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'CEO_MANUAL_PUBLICATION_LINKED_TO_SHADOW',at:now,auditKey,channels:delivered.map(item=>text(item.channel)),xPostId:metadata.x?.postId||null,externalEffectsExecuted:true}]};
  await store.put(persisted.key,JSON.stringify(updated));
  await store.put('betpro:shadow:picks:latest',JSON.stringify({key:persisted.key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state,humanReviewDecision:'APPROVE',approvalMode:'CEO_MANUAL_OVERRIDE',decidedAt:updated.humanReviewDecision?.decidedAt||null}));
  await writeJson(store,auditKey,{...audit,shadowBridge:{ok:true,recordId:updated.recordId,key:persisted.key,linkedAt:now,samePendingRecord:false,xPostId:metadata.x?.postId||null,telegramMessageIds:metadata.telegram.map(item=>item.messageId).filter(value=>value!==null)}});
  return{ok:true,recordId:updated.recordId,key:persisted.key,samePendingRecord:false,xPostId:metadata.x?.postId||null,telegramDeliveries:metadata.telegram.length};
}
export async function handleManualLivePublishCallbackWithShadowBridge(request,env={},options={}){
  let payload=null;try{payload=await request.clone().json();}catch{}
  if(payload)await persistPrePublicationDecision(env,payload).catch(()=>undefined);
  const baseFetch=options.fetchImpl||fetch,callbackFetch=wrapManualCallbackFetch(baseFetch);
  const response=await handleManualLivePublishCallback(request,env,{...options,fetchImpl:callbackFetch});
  let body=null;try{body=await response.clone().json();}catch{}
  if(payload&&body)await reconcileManualCallbackKeyboard(env,payload,body,baseFetch).catch(()=>undefined);
  if(payload&&body?.auditKey)await reconcileManualLivePublicationToShadow(env,payload,body).catch(()=>undefined);
  return response;
}
export{persistPrePublicationDecision,linkPublicationToExistingShadow,callbackAuthenticated};
export default{handleManualLivePublishCallbackWithShadowBridge,reconcileManualLivePublicationToShadow,persistPrePublicationDecision};
