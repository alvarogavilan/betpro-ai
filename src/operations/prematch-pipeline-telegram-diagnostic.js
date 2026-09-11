import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

const PREVIEW_KEY='feed:ingestion:last-preview:v1';
const PROGRESS_KEY='feed:ingestion:stage-progress:v1';
const LAST_SENT_KEY='operations:prematch-pipeline-telegram-diagnostic:last:v1';
const text=v=>String(v??'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const esc=v=>text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function intelligenceMetrics(preview={}){return preview?.metrics?.consensus?.intelligenceEvidence||{};}
function bet365Metrics(preview={}){return preview?.metrics?.consensus?.bet365Reference||{};}
function summary(preview={},progress={}){
  const intelligence=intelligenceMetrics(preview),bet365=bet365Metrics(preview),picks=Array.isArray(preview?.picks)?preview.picks:[],blocked=Array.isArray(preview?.blocked)?preview.blocked:[];
  return{
    fetchedAt:preview?.fetchedAt||progress?.fetchedAt||null,
    completedAt:preview?.completedAt||null,
    lastStage:progress?.lastStage||null,
    cumulativeMs:num(progress?.cumulativeMs),
    observedEvents:num(preview?.eventsReceived),
    acceptedForReview:num(preview?.opportunitiesAccepted),
    rejected:num(preview?.opportunitiesRejected),
    consensusProcessed:num(preview?.metrics?.consensus?.processed),
    consensusEligible:num(preview?.metrics?.consensus?.eligible),
    evidenceRequested:num(intelligence?.candidatesRequested),
    evidenceJoined:num(intelligence?.joined),
    evidenceSkippedBlocked:num(intelligence?.skippedBlocked),
    bet365Covered:num(bet365?.candidatesCovered??bet365?.covered??bet365?.joined),
    picks:picks.length,
    reviewBest:Boolean(preview?.bestPick),
    blocked:blocked.length,
    providerError:preview?.metrics?.providerError||null,
    blockers:[...new Set(Array.isArray(preview?.blockers)?preview.blockers:[])].slice(0,12)
  };
}
function message(s={}){
  const lines=['⚽ <b>BETPRO AI — PREMATCH FUNNEL</b>','',`Última etapa persistida: <b>${esc(s.lastStage||'SIN CICLO')}</b> · ${(s.cumulativeMs/1000).toFixed(1)}s`,`Eventos observados: <b>${s.observedEvents}</b>`,`Consenso procesado: <b>${s.consensusProcessed}</b> · elegibles: <b>${s.consensusEligible}</b>`,`Evidencia solicitada: <b>${s.evidenceRequested}</b> · unida: <b>${s.evidenceJoined}</b> · bloqueada antes: <b>${s.evidenceSkippedBlocked}</b>`,`Bet365 cubiertos: <b>${s.bet365Covered}</b>`,`Revisión: aceptados <b>${s.acceptedForReview}</b> · rechazados <b>${s.rejected}</b>`,`Salida: picks gobernados <b>${s.picks}</b> · bestPick <b>${s.reviewBest?'SÍ':'NO'}</b> · descartados <b>${s.blocked}</b>`];
  if(s.providerError)lines.push(`Provider error: <b>${esc(s.providerError)}</b>`);
  if(s.blockers.length)lines.push(`Bloqueos finales: <b>${esc(s.blockers.join(', '))}</b>`);
  if(!s.completedAt)lines.push('','El último ciclo no tiene resultado completo en cache; la etapa persistida indica dónde llegó realmente.');
  else lines.push('','PREMATCH sigue requiriendo revisión humana. No se ha publicado ni apostado automáticamente desde este diagnóstico.');
  return lines.join('\n');
}
function fingerprint(s={}){return JSON.stringify([s.fetchedAt,s.completedAt,s.lastStage,s.observedEvents,s.consensusProcessed,s.consensusEligible,s.evidenceRequested,s.evidenceJoined,s.bet365Covered,s.acceptedForReview,s.picks,s.reviewBest,s.providerError,s.blockers]);}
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
