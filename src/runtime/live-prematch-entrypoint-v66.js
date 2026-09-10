import runtime,{report} from './live-prematch-entrypoint-v65.js';
import {privateReviewTelegramCredentialPairs} from '../operations/private-review-telegram-sender.js';

const REPORT_KEY='operations:history:telegram-summary:v66:2026-09-10';
const text=v=>String(v??'').trim();
function fmt(n){return Number.isFinite(Number(n))?Number(n).toFixed(2):'0.00';}
function summaryText(data={}){
  const s=data.summary||{};
  return [
    '📊 <b>BETPRO AI — HISTÓRICO REAL</b>','',
    `Publicados: <b>${s.published??0}</b>`,
    `Liquidados: <b>${s.settled??0}</b>`,
    `Ganados: <b>${s.won??0}</b>`,
    `Perdidos: <b>${s.lost??0}</b>`,
    `Push: <b>${s.push??0}</b> · Void: <b>${s.void??0}</b>`,
    `Pendientes: <b>${s.pending??0}</b>`,
    `Unidades netas (1u plana): <b>${Number(s.units||0)>=0?'+':''}${fmt(s.units)} u</b>`,
    `Acierto: <b>${s.hitRate===null||s.hitRate===undefined?'—':fmt(s.hitRate)+'%'}</b>`,
    `ROI: <b>${s.roi===null||s.roi===undefined?'—':fmt(s.roi)+'%'}</b>`,
    '',
    'Cálculo: verde = cuota−1u · rojo = −1u · push/void = 0u.'
  ].join('\n');
}
async function sendTelegram(token,chatId,message){
  const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await r.json();}catch{}
  return r.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,status:r.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}
async function sendHistorySummaryOnce(env={}){
  const kv=env?.LIVE_KV;if(!kv?.get||!kv?.put)return{ok:false,reason:'LIVE_KV_REQUIRED'};
  if(await kv.get(REPORT_KEY))return{ok:true,skipped:'ALREADY_SENT'};
  const data=await report(env,200);if(!data?.ok)return{ok:false,reason:data?.reason||'HISTORY_REPORT_FAILED'};
  const pairs=privateReviewTelegramCredentialPairs(env,{allowAlertFallback:true});if(!pairs.length)return{ok:false,reason:'TELEGRAM_DESTINATION_REQUIRED'};
  const attempts=[];
  for(const p of pairs){const r=await sendTelegram(p.token,p.chatId,summaryText(data));attempts.push({tokenSource:p.tokenSource,chatIdSource:p.chatIdSource,ok:r.ok===true,status:r.status??null,error:r.error??null});if(r.ok){await kv.put(REPORT_KEY,JSON.stringify({sentAt:new Date().toISOString(),messageId:r.messageId,summary:data.summary}),{expirationTtl:60*60*24*30});return{ok:true,messageId:r.messageId,summary:data.summary,attempts};}}
  return{ok:false,reason:'ALL_TELEGRAM_DESTINATIONS_FAILED',attempts};
}
export default{
  fetch(request,env,ctx){return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);ctx?.waitUntil?.(sendHistorySummaryOnce(env).catch(()=>null));return base;}
};
export{REPORT_KEY,summaryText,sendHistorySummaryOnce};
