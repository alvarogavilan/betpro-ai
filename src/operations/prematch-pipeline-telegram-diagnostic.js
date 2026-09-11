import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

const PREVIEW_KEY='feed:ingestion:last-preview:v1';
const PROGRESS_KEY='feed:ingestion:stage-progress:v1';
const LAST_SENT_KEY='operations:prematch-pipeline-telegram-diagnostic:last:v1';
const text=v=>String(v??'').trim();
const finite=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const esc=v=>text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const shown=v=>v===null||v===undefined?'?':String(v);
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function summary(preview={},progress={}){
  const progressCycle=text(progress?.fetchedAt),previewCycle=text(preview?.fetchedAt),sameCycle=!progressCycle||!previewCycle||progressCycle===previewCycle,source=sameCycle?preview:{};
  const intelligence=source?.metrics?.consensus?.intelligenceEvidence||{},bet365=source?.metrics?.consensus?.bet365Reference||{},coverage=source?.metrics?.consensus?.coverage||{},picks=Array.isArray(source?.picks)?source.picks:[],blocked=Array.isArray(source?.blocked)?source.blocked:[];
  return{
    fetchedAt:progressCycle||previewCycle||null,completedAt:sameCycle?(source?.completedAt||null):null,sameCycle,lastStage:progress?.lastStage||null,cumulativeMs:finite(progress?.cumulativeMs)??0,
    observedEvents:sameCycle?finite(source?.eventsReceived):null,acceptedForReview:sameCycle?finite(source?.opportunitiesAccepted):null,rejected:sameCycle?finite(source?.opportunitiesRejected):null,
    consensusProcessed:sameCycle?finite(source?.metrics?.consensus?.processed):null,consensusEligible:sameCycle?finite(source?.metrics?.consensus?.eligible):null,
    evidenceRequested:sameCycle?finite(intelligence?.candidatesRequested):null,evidenceJoined:sameCycle?finite(intelligence?.joined):null,evidenceSkippedBlocked:sameCycle?finite(intelligence?.skippedBlocked):null,
    bet365Covered:sameCycle?finite(coverage?.candidatesCovered??bet365?.candidatesCovered??bet365?.covered??bet365?.joined):null,
    picks:sameCycle?picks.length:null,reviewBest:sameCycle?Boolean(source?.bestPick):null,blocked:sameCycle?blocked.length:null,providerError:sameCycle?(source?.metrics?.providerError||null):null,
    blockers:sameCycle?[...new Set(Array.isArray(source?.blockers)?source.blockers:[])].slice(0,12):[]
  };
}
function message(s={}){
  const best=s.reviewBest===null?'?':(s.reviewBest?'SÍ':'NO');
  const lines=['⚽ <b>BETPRO AI — PREMATCH FUNNEL</b>','',`Última etapa persistida: <b>${esc(s.lastStage||'SIN CICLO')}</b> · ${(Number(s.cumulativeMs||0)/1000).toFixed(1)}s`,`Eventos observados: <b>${shown(s.observedEvents)}</b>`,`Consenso procesado: <b>${shown(s.consensusProcessed)}</b> · elegibles: <b>${shown(s.consensusEligible)}</b>`,`Evidencia solicitada: <b>${shown(s.evidenceRequested)}</b> · unida: <b>${shown(s.evidenceJoined)}</b> · bloqueada antes: <b>${shown(s.evidenceSkippedBlocked)}</b>`,`Bet365 cubiertos: <b>${shown(s.bet365Covered)}</b>`,`Revisión: aceptados <b>${shown(s.acceptedForReview)}</b> · rechazados <b>${shown(s.rejected)}</b>`,`Salida: picks gobernados <b>${shown(s.picks)}</b> · bestPick <b>${best}</b> · descartados <b>${shown(s.blocked)}</b>`];
  if(s.providerError)lines.push(`Provider error: <b>${esc(s.providerError)}</b>`);
  if(s.blockers.length)lines.push(`Bloqueos finales: <b>${esc(s.blockers.join(', '))}</b>`);
  if(!s.sameCycle)lines.push('','El ciclo en curso es posterior al último resultado completo: los contadores no demostrados se muestran como “?”.');
  else if(!s.completedAt)lines.push('','El ciclo no tiene resultado completo en cache; la etapa persistida indica dónde llegó realmente.');
  else lines.push('','PREMATCH sigue requiriendo revisión humana. Este diagnóstico no publica ni apuesta.');
  return lines.join('\n');
}
function fingerprint(s={}){return JSON.stringify([s.sameCycle,s.lastStage,s.observedEvents,s.consensusProcessed,s.consensusEligible,s.evidenceRequested,s.evidenceJoined,s.evidenceSkippedBlocked,s.bet365Covered,s.acceptedForReview,s.rejected,s.picks,s.reviewBest,s.blocked,s.providerError,s.blockers]);}
async function send(token,chatId,body){const response=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:body,parse_mode:'HTML',disable_web_page_preview:true})});let json={};try{json=await response.json();}catch{}return response.ok&&json?.ok===true?{ok:true,messageId:json?.result?.message_id??null}:{ok:false,status:response.status,error:text(json?.description)||'TELEGRAM_SEND_FAILED'};}
async function sendPrematchPipelineDiagnostic(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,reason:'STORE_REQUIRED'};
  const [preview,progress,last]=await Promise.all([readJson(kv,PREVIEW_KEY),readJson(kv,PROGRESS_KEY),readJson(kv,LAST_SENT_KEY)]);if(!preview&&!progress)return{ok:false,reason:'PREMATCH_PIPELINE_STATE_MISSING'};
  const s=summary(preview||{},progress||{}),fp=fingerprint(s),nowMs=Number(options.nowMs??Date.now()),lastAt=Date.parse(last?.sentAt||''),elapsed=Number.isFinite(lastAt)?nowMs-lastAt:Infinity;
  if(last?.fingerprint===fp&&elapsed<60*60*1000)return{ok:true,skipped:'UNCHANGED_WITHIN_ONE_HOUR',summary:s};
  const pairs=privateReviewTelegramCredentialPairs(env,{allowAlertFallback:true});if(!pairs.length)return{ok:false,reason:'TELEGRAM_DESTINATION_REQUIRED',summary:s};
  for(const pair of pairs){const result=await send(pair.token,pair.chatId,message(s));if(result.ok){await kv.put(LAST_SENT_KEY,JSON.stringify({sentAt:new Date(nowMs).toISOString(),fingerprint:fp,messageId:result.messageId}),{expirationTtl:7*24*60*60});return{ok:true,messageId:result.messageId,summary:s};}}
  return{ok:false,reason:'ALL_TELEGRAM_DESTINATIONS_FAILED',summary:s};
}
export{PREVIEW_KEY,PROGRESS_KEY,LAST_SENT_KEY,summary,message,fingerprint,sendPrematchPipelineDiagnostic};
export default{sendPrematchPipelineDiagnostic};
