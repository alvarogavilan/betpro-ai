import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const LAST_KEY='operations:rapid-sports-telegram-diagnostic:last:v1';
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function esc(v){return text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function n(v){const x=Number(v);return Number.isFinite(x)?x:0;}
function fingerprint(report={}){const c=report.counts||{},h=report.reviewHandoff||{};return JSON.stringify([c.prematchEsports,c.prematchTableTennis,c.liveEsports,c.liveTableTennis,c.settledEsports,c.settledTableTennis,c.derivedMarketsSeen,c.statisticallyReady,c.liveStatisticallyReady,c.strong,c.high,h.candidatesReceived,h.attempts,h.successful,h.blockers]);}
function message(report={}){
  const c=report.counts||{},h=report.reviewHandoff||{},top=(report.candidates||[]).slice(0,3);
  const lines=[
    '🔬 <b>BETPRO AI — RAPID SPORTS FUNNEL</b>','',
    `ESPORTS: PRE <b>${n(c.prematchEsports)}</b> · LIVE <b>${n(c.liveEsports)}</b> · históricos <b>${n(c.settledEsports)}</b>`,
    `TENIS MESA: PRE <b>${n(c.prematchTableTennis)}</b> · LIVE <b>${n(c.liveTableTennis)}</b> · históricos <b>${n(c.settledTableTennis)}</b>`,
    `Mercados derivados vistos: <b>${n(c.derivedMarketsSeen)}</b>`,
    `Statistically ready: <b>${n(c.statisticallyReady)}</b> · LIVE ready: <b>${n(c.liveStatisticallyReady)}</b>`,
    `STRONG ≥62%: <b>${n(c.strong)}</b> · HIGH ≥68%: <b>${n(c.high)}</b>`,
    `Handoff: candidatos <b>${n(h.candidatesReceived)}</b> · intentos <b>${n(h.attempts)}</b> · éxitos <b>${n(h.successful)}</b>`
  ];
  const blockers=Array.isArray(h.blockers)?h.blockers:[];
  if(blockers.length)lines.push(`Bloqueos: <b>${esc(blockers.join(', '))}</b>`);
  if(top.length){lines.push('','<b>Top candidatos actuales</b>');for(const r of top){lines.push(`• ${esc(r.sport)} ${esc(r.phase)} · ${esc(r.home?.display||r.home?.name)} vs ${esc(r.away?.display||r.away?.name)} · ${esc(r.marketName)} ${esc(r.selection)} ${r.line??''} · @${r.odds??'?'} · p cons. ${r.fairProbabilityConservative?`${(Number(r.fairProbabilityConservative)*100).toFixed(1)}%`:'?'}`);}}
  if(!top.length)lines.push('','No hay candidato derivado listo en este ciclo. El mensaje muestra dónde se está quedando el embudo.');
  return lines.join('\n');
}
async function send(token,chatId,body){const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:body,parse_mode:'HTML',disable_web_page_preview:true})});let j={};try{j=await r.json();}catch{}return r.ok&&j?.ok===true?{ok:true,messageId:j?.result?.message_id??null}:{ok:false,status:r.status,error:text(j?.description)||'TELEGRAM_SEND_FAILED'};}
export async function sendRapidSportsDiagnostic(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,reason:'STORE_REQUIRED'};
  const raw=await kv.get(STATUS_KEY);if(!raw)return{ok:false,reason:'RAPID_STATUS_MISSING'};
  let report;try{report=JSON.parse(raw);}catch{return{ok:false,reason:'RAPID_STATUS_INVALID'};}
  const nowMs=Number(options.nowMs??Date.now()),fp=fingerprint(report),lastRaw=await kv.get(LAST_KEY);let last={};try{last=lastRaw?JSON.parse(lastRaw):{};}catch{}
  const elapsed=Number.isFinite(Date.parse(last.sentAt))?nowMs-Date.parse(last.sentAt):Infinity;
  const hasCandidate=(report.candidates||[]).length>0;
  if(last.fingerprint===fp&&!hasCandidate&&elapsed<60*60*1000)return{ok:true,skipped:'UNCHANGED_WITHIN_ONE_HOUR'};
  if(last.fingerprint===fp&&hasCandidate&&elapsed<15*60*1000)return{ok:true,skipped:'UNCHANGED_CANDIDATE_WITHIN_15_MIN'};
  const pairs=privateReviewTelegramCredentialPairs(env,{allowAlertFallback:true});if(!pairs.length)return{ok:false,reason:'TELEGRAM_DESTINATION_REQUIRED'};
  for(const p of pairs){const r=await send(p.token,p.chatId,message(report));if(r.ok){await kv.put(LAST_KEY,JSON.stringify({sentAt:new Date(nowMs).toISOString(),fingerprint:fp,messageId:r.messageId}),{expirationTtl:7*24*60*60});return{ok:true,messageId:r.messageId,counts:report.counts,reviewHandoff:report.reviewHandoff};}}
  return{ok:false,reason:'ALL_TELEGRAM_DESTINATIONS_FAILED'};
}
export {STATUS_KEY,LAST_KEY,fingerprint,message};
export default {sendRapidSportsDiagnostic};
