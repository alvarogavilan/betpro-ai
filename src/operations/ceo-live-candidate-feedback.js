import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const PICK_LANE_STATUS_KEY='scheduler:pick-lanes:last:v1';
const PRIVATE_REVIEW_STATUS_KEY='scheduler:private-review:last:v1';
const CANDIDATE_KEY_PREFIX='betpro:ceo:live-feedback:candidate:v1:';
const VERDICT_KEY_PREFIX='betpro:ceo:live-feedback:verdict:v1:';
const NOTIFIED_KEY_PREFIX='betpro:ceo:live-feedback:notified:v1:';
const LATEST_CANDIDATE_KEY='betpro:ceo:live-feedback:latest-candidate:v1';
const LATEST_VERDICT_KEY='betpro:ceo:live-feedback:latest-verdict:v1';
const TRAINING_KEY_PREFIX='betpro:ceo:live-feedback:training:v1:';
const DEFAULT_PUBLIC_BASE='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const CANDIDATE_TTL_SECONDS=60*60*24*30;
const NOTIFIED_TTL_SECONDS=60*60*6;
const TRAINING_TTL_SECONDS=60*60*24*365;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function unique(values=[]){return[...new Set(values.map(text).filter(Boolean))].slice(0,12);}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function html(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function pct(value){const n=finite(value);if(n===null)return null;return Math.abs(n)<=1?n*100:n;}
function stableHash(value){const raw=JSON.stringify(value);let h=2166136261;for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJsonKey(store,key,value,ttl=CANDIDATE_TTL_SECONDS){if(!store?.put)return false;await store.put(key,JSON.stringify(value),{expirationTtl:ttl});return true;}
function marketCandidates(event={}){const radar=object(event.radar);return[radar.bestVerifiedMarket,...list(radar.rankedVerifiedMarkets),...list(radar.recommendedMarkets)].filter(Boolean);}
function sameMarket(left={},right={}){const lm=normalize(left.market),rm=normalize(right.market),ls=normalize(left.selection),rs=normalize(right.selection),ll=finite(left.line),rl=finite(right.line),lp=normalize(left.period||'live'),rp=normalize(right.period||'live');return(!lm||!rm||lm===rm)&&(!ls||!rs||ls===rs)&&(ll===null||rl===null||ll===rl)&&lp===rp;}
function bet365QuoteFor(event={},selected={}){const quotes=list(event?.radar?.prefetchedConsensusQuotes);return quotes.find(quote=>normalize(quote?.bookmaker)==='bet365'&&sameMarket(quote,selected))||quotes.find(quote=>normalize(quote?.bookmaker)==='bet365')||null;}
function candidateBlockers(event={},laneStatus={}){const radar=object(event.radar),coverage=object(radar.marketCoverage);return unique([text(laneStatus.nearestBlocker),...list(laneStatus.blockers),...list(radar.blockers),text(coverage.blocker)]);}
function provisionalVerdict({selected=null,bet365=null,blockers=[]}={}){
  if(!selected)return'SIN_VEREDICTO_TECNICO';
  const ev=pct(selected.expectedValue),edge=pct(selected.edge),codes=unique(blockers).join('|').toUpperCase();
  if((ev!==null&&ev<=0)||(edge!==null&&edge<=0))return'DESCARTAR_VALUE_NO_POSITIVO';
  if(!bet365)return'PENDIENTE_BET365';
  if(codes.includes('COMMITTEE_VETO')||codes.includes('COMMITTEE_REJECTED'))return'DESCARTAR_COMITE';
  if(codes.includes('THREE_BOOKMAKER')||codes.includes('INSUFFICIENT_BOOKMAKERS'))return'ME_GUSTA_PERO_FALTA_CONSENSO';
  if(codes.includes('HISTORICAL')||codes.includes('SPORTING')||codes.includes('STAT')||codes.includes('SIGNAL')||codes.includes('EVIDENCE'))return'INTERESANTE_PENDIENTE_EVIDENCIA';
  return'ME_GUSTA_PROVISIONALMENTE';
}
function eventCandidate(event={},laneStatus={},source='verified_candidate'){
  const selected=marketCandidates(event)[0]||null,bet365=selected?bet365QuoteFor(event,selected):null,blockers=candidateBlockers(event,laneStatus),modelProbability=finite(selected?.modelProbability),expectedValue=pct(selected?.expectedValue),edge=pct(selected?.edge),fairOdds=modelProbability&&modelProbability>0?1/modelProbability:finite(selected?.fairOdds),candidate={
    source,fixtureId:text(event.fixtureId)||null,homeTeam:text(event.homeTeam)||null,awayTeam:text(event.awayTeam)||null,competition:text(event.competition)||null,minute:finite(event.minute),scoreline:text(event.scoreline)||null,
    market:text(selected?.market)||null,selection:text(selected?.selection)||null,line:finite(selected?.line),period:text(selected?.period)||'live',bet365Odd:finite(bet365?.decimalOdd??selected?.bet365Odd??selected?.odd),quoteTimestamp:text(bet365?.timestamp||bet365?.quoteTimestamp||selected?.quoteTimestamp)||null,
    modelProbability,expectedValuePct:expectedValue,edgePct:edge,fairOdds,confidencePct:pct(selected?.confidence),opportunityScore:finite(selected?.opportunityScore),blockers,stage:source,notAPick:true,humanReviewStillRequired:true
  };
  candidate.provisionalVerdict=provisionalVerdict({selected,bet365,blockers});
  return candidate;
}
const TRACE_STAGE_SCORE={markets_received:5,bet365_payload:4,matching:3,query_target_selection:2};
function traceCandidate(snapshot={},laneStatus={}){
  const trace=list(snapshot.bet365PipelineTrace).filter(item=>text(item.homeTeam)&&text(item.awayTeam));if(!trace.length)return null;
  const ranked=[...trace].sort((a,b)=>(TRACE_STAGE_SCORE[text(b.lostAt)]||0)-(TRACE_STAGE_SCORE[text(a.lostAt)]||0));const row=ranked[0];
  return{source:'bet365_pipeline_trace',fixtureId:text(row.fixtureId)||null,homeTeam:text(row.homeTeam)||null,awayTeam:text(row.awayTeam)||null,competition:null,minute:null,scoreline:null,market:null,selection:null,line:null,period:'live',bet365Odd:null,quoteTimestamp:null,modelProbability:null,expectedValuePct:null,edgePct:null,fairOdds:null,confidencePct:null,opportunityScore:null,blockers:unique([text(row.reason),text(laneStatus.nearestBlocker),...list(laneStatus.blockers)]),stage:text(row.lostAt)||'pipeline',provisionalVerdict:'SIN_VEREDICTO_TECNICO',notAPick:true,humanReviewStillRequired:true};
}
function candidateFingerprint(candidate={}){return stableHash({fixtureId:candidate.fixtureId,homeTeam:candidate.homeTeam,awayTeam:candidate.awayTeam,market:candidate.market,selection:candidate.selection,line:candidate.line,period:candidate.period,bet365Odd:candidate.bet365Odd,blockers:candidate.blockers,provisionalVerdict:candidate.provisionalVerdict});}
function selectCeoLiveCandidate(snapshot={},laneStatus={}){
  const verified=list(snapshot.verifiedCandidates);if(verified.length)return eventCandidate(verified[0],laneStatus,'verified_candidate');
  const candidates=list(snapshot.candidates);if(candidates.length)return eventCandidate(candidates[0],laneStatus,'radar_candidate');
  const events=list(snapshot.events).filter(event=>marketCandidates(event).length);if(events.length)return eventCandidate(events[0],laneStatus,'radar_event');
  return traceCandidate(snapshot,laneStatus);
}
function verdictLabel(value){return({ME_GUSTA_PROVISIONALMENTE:'ME GUSTA PROVISIONALMENTE',ME_GUSTA_PERO_FALTA_CONSENSO:'ME GUSTA, PERO FALTA CONSENSO',INTERESANTE_PENDIENTE_EVIDENCIA:'INTERESANTE, PENDIENTE DE EVIDENCIA',PENDIENTE_BET365:'SIN VEREDICTO: FALTA BET365',DESCARTAR_VALUE_NO_POSITIVO:'DESCARTAR: VALUE NO POSITIVO',DESCARTAR_COMITE:'DESCARTAR: VETO DEL COMITÉ',SIN_VEREDICTO_TECNICO:'SIN VEREDICTO: BLOQUEO TÉCNICO'})[text(value)]||text(value)||'SIN VEREDICTO';}
function valueLine(label,value,suffix=''){return value===null||value===undefined||value===''?null:`${label}: <b>${html(value)}${suffix}</b>`;}
function buildCeoCandidateMessage(candidate={}){
  const rows=['🧠 <b>BETPRO AI — CANDIDATO LIVE · SOLO CEO</b>','⚠️ <b>NO ES PICK · NO APOSTAR · NO PUBLICAR</b>','',`⚽ <b>${html(candidate.homeTeam||'Equipo no identificado')} — ${html(candidate.awayTeam||'Equipo no identificado')}</b>`];
  const context=[candidate.minute!==null?`${candidate.minute}'`:null,candidate.scoreline||null,candidate.competition||null].filter(Boolean).join(' · ');if(context)rows.push(html(context));
  rows.push('');
  if(candidate.market)rows.push(`Mercado: <b>${html(candidate.market)}</b>`);
  if(candidate.selection)rows.push(`Selección: <b>${html(candidate.selection)}${candidate.line!==null?` ${html(candidate.line)}`:''}</b>`);
  rows.push(candidate.bet365Odd!==null?`Bet365: <b>${html(candidate.bet365Odd)}</b>${candidate.quoteTimestamp?` · ${html(candidate.quoteTimestamp)}`:''}`:'Bet365: <b>aún no disponible/verificada para esta selección</b>');
  const model=valueLine('Prob. modelo',candidate.modelProbability!==null?(candidate.modelProbability*100).toFixed(1):null,'%'),fair=valueLine('Cuota justa',candidate.fairOdds!==null?candidate.fairOdds.toFixed(2):null),ev=valueLine('Value',candidate.expectedValuePct!==null?candidate.expectedValuePct.toFixed(1):null,'%'),edge=valueLine('Edge',candidate.edgePct!==null?candidate.edgePct.toFixed(1):null,'%');for(const line of[model,fair,ev,edge])if(line)rows.push(line);
  rows.push('',`🤖 Veredicto BetPro: <b>${html(verdictLabel(candidate.provisionalVerdict))}</b>`,`🧱 Bloqueo actual: <code>${html(candidate.blockers?.[0]||'SIN_BLOQUEO_PUBLICADO')}</code>`);
  if(candidate.blockers?.length>1)rows.push(`Otros gates: ${candidate.blockers.slice(1,4).map(html).join(' · ')}`);
  rows.push('','Tu botón guarda feedback deportivo para comparar después con el resultado. <b>No aprueba el pick y no activa ninguna publicación.</b>');return rows.join('\n');
}
async function hmac(secret,payload){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(text(secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return[...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,12);}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function feedbackKeyboard(secret,id){const like=await hmac(secret,`l:${id}`),dislike=await hmac(secret,`d:${id}`),neutral=await hmac(secret,`n:${id}`);return{inline_keyboard:[[{text:'👍 Me gusta',callback_data:`ceo:l:${id}:${like}`},{text:'👎 No me gusta',callback_data:`ceo:d:${id}:${dislike}`}],[{text:'🤷 Sin opinión aún',callback_data:`ceo:n:${id}:${neutral}`}]]};}
async function telegramCall(token,method,payload,fetchImpl=fetch){const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{response,body};}
async function sendTelegramPreview(credentials,message,keyboard,env={},fetchImpl=fetch){const base=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_PUBLIC_BASE;await telegramCall(credentials.token,'setWebhook',{url:`${base}/api/telegram/pick-review-webhook`,allowed_updates:['callback_query']},fetchImpl);const{response,body}=await telegramCall(credentials.token,'sendMessage',{chat_id:credentials.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true,reply_markup:keyboard},fetchImpl);if(response.ok&&body?.ok===true)return{ok:true,messageId:body?.result?.message_id??null,chatId:String(body?.result?.chat?.id??credentials.chatId)};return{ok:false,error:'CEO_LIVE_FEEDBACK_TELEGRAM_SEND_FAILED',httpStatus:response.status,detail:text(body?.description)};}
async function sendCeoLiveCandidatePreview(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const [snapshot,laneStatus,privateReview]=await Promise.all([readJsonKey(store,SNAPSHOT_KEY),readJsonKey(store,PICK_LANE_STATUS_KEY),readJsonKey(store,PRIVATE_REVIEW_STATUS_KEY)]);
  if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  if(privateReview?.reviewRequested===true&&privateReview?.messageReceiptPresent===true)return{ok:true,skipped:true,reason:'OFFICIAL_PRIVATE_REVIEW_ALREADY_DELIVERED'};
  const candidate=selectCeoLiveCandidate(snapshot,object(laneStatus?.live));if(!candidate?.homeTeam||!candidate?.awayTeam)return{ok:true,skipped:true,reason:'NO_IDENTIFIABLE_LIVE_CANDIDATE'};
  const fingerprint=candidateFingerprint(candidate),id=fingerprint,notifiedKey=`${NOTIFIED_KEY_PREFIX}${fingerprint}`;if(await store.get(notifiedKey))return{ok:true,skipped:true,reason:'CEO_CANDIDATE_ALREADY_NOTIFIED',id};
  const record={...candidate,id,fingerprint,observedAt:text(snapshot.generatedAt)||new Date(options.nowMs||Date.now()).toISOString(),sourceSnapshotKey:SNAPSHOT_KEY};
  await writeJsonKey(store,`${CANDIDATE_KEY_PREFIX}${id}`,record);await writeJsonKey(store,LATEST_CANDIDATE_KEY,{id,fingerprint,observedAt:record.observedAt});
  const credentials=privateReviewTelegramCredentialPairs(env)[0];if(!credentials)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED',id};
  const keyboard=await feedbackKeyboard(env.BETPRO_ADMIN_TOKEN,id),message=buildCeoCandidateMessage(record),sent=await sendTelegramPreview(credentials,message,keyboard,env,options.fetchImpl||fetch);if(!sent.ok)return{...sent,id};
  await writeJsonKey(store,notifiedKey,{id,fingerprint,notifiedAt:new Date(options.nowMs||Date.now()).toISOString(),messageId:sent.messageId},NOTIFIED_TTL_SECONDS);return{ok:true,skipped:false,id,fingerprint,messageId:sent.messageId,provisionalVerdict:record.provisionalVerdict,blocker:record.blockers?.[0]||null};
}
function feedbackAction(value){return({l:'LIKE',d:'DISLIKE',n:'NEUTRAL'})[text(value)]||null;}
async function handleCeoLiveFeedbackCallback(request,env={},options={}){
  let body=null;try{body=await request.clone().json();}catch{}const query=body?.callback_query,data=text(query?.data),parts=data.split(':');if(parts.length!==4||parts[0]!=='ceo')return json({ok:false,error:'INVALID_CEO_FEEDBACK_CALLBACK'},400);
  const[,action,id,signature]=parts,verdict=feedbackAction(action);if(!verdict)return json({ok:false,error:'INVALID_CEO_FEEDBACK_ACTION'},400);
  const chatId=text(query?.message?.chat?.id),credentials=privateReviewTelegramCredentialPairs(env).find(pair=>text(pair.chatId)===chatId);if(!credentials)return json({ok:false,error:'PRIVATE_CEO_CHAT_REQUIRED'},403);
  const expected=await hmac(env.BETPRO_ADMIN_TOKEN,`${action}:${id}`);if(!sameText(signature,expected))return json({ok:false,error:'INVALID_CEO_FEEDBACK_SIGNATURE'},403);
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},503);const candidate=await readJsonKey(store,`${CANDIDATE_KEY_PREFIX}${id}`);if(!candidate)return json({ok:false,error:'CEO_CANDIDATE_NOT_FOUND'},404);
  const at=new Date().toISOString(),record={id,verdict,at,source:'telegram_ceo_feedback',candidate:{fixtureId:candidate.fixtureId,homeTeam:candidate.homeTeam,awayTeam:candidate.awayTeam,market:candidate.market,selection:candidate.selection,line:candidate.line,bet365Odd:candidate.bet365Odd,modelProbability:candidate.modelProbability,expectedValuePct:candidate.expectedValuePct,edgePct:candidate.edgePct,blockers:candidate.blockers,provisionalVerdict:candidate.provisionalVerdict}};
  await writeJsonKey(store,`${VERDICT_KEY_PREFIX}${id}`,record,TRAINING_TTL_SECONDS);await writeJsonKey(store,LATEST_VERDICT_KEY,record,TRAINING_TTL_SECONDS);await writeJsonKey(store,`${TRAINING_KEY_PREFIX}${at}:${id}`,record,TRAINING_TTL_SECONDS);await writeJsonKey(store,`${CANDIDATE_KEY_PREFIX}${id}`,{...candidate,ceoFeedback:{verdict,at}},CANDIDATE_TTL_SECONDS);
  const label=verdict==='LIKE'?'ME GUSTA':verdict==='DISLIKE'?'NO ME GUSTA':'SIN OPINIÓN AÚN';await telegramCall(credentials.token,'answerCallbackQuery',{callback_query_id:query?.id,text:`Feedback BetPro guardado: ${label}`,show_alert:false},options.fetchImpl||fetch);return json({ok:true,id,verdict,persisted:true,doesNotApprovePick:true,doesNotPublish:true});
}

export{SNAPSHOT_KEY,PICK_LANE_STATUS_KEY,PRIVATE_REVIEW_STATUS_KEY,CANDIDATE_KEY_PREFIX,VERDICT_KEY_PREFIX,LATEST_CANDIDATE_KEY,LATEST_VERDICT_KEY,selectCeoLiveCandidate,candidateFingerprint,provisionalVerdict,buildCeoCandidateMessage,feedbackKeyboard,sendCeoLiveCandidatePreview,handleCeoLiveFeedbackCallback};
export default{selectCeoLiveCandidate,sendCeoLiveCandidatePreview,handleCeoLiveFeedbackCallback};
