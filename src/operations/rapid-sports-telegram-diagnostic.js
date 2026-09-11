import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const CONFIDENCE_STATUS_KEY='operations:rapid-sports-confidence-force:v1';
const LAST_KEY='operations:rapid-sports-telegram-diagnostic:last:v1';
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function esc(v){return text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function n(v){const x=Number(v);return Number.isFinite(x)?x:0;}
function fingerprint(report={},confidence={}){const c=report.counts||{},h=report.reviewHandoff||{},x=confidence.counts||{};return JSON.stringify([c.prematchEsports,c.prematchTableTennis,c.liveEsports,c.liveTableTennis,c.settledEsports,c.settledTableTennis,c.tableTennisPointHistoryUsable,c.tableTennisPointHistoryCoveragePct,c.derivedMarketsSeen,c.providerSpreadSeen,c.providerTotalsSeen,c.totalPointsMarketsSeen,c.totalPointsEvidenceReady,c.ambiguousPointSpreadObserved,c.ttFamilyFallbackGroups,c.ttFamilyFallbackReady,c.esportsParticipantFallbackGroups,c.esportsParticipantFallbackReady,c.statisticallyReady,c.liveStatisticallyReady,c.strong,c.high,h.candidatesReceived,h.attempts,h.successful,h.blockers,x.observedEvents,x.evidenceEvaluated,x.evidenceReady,x.pAbove50,x.oddsAbove140,x.positiveEV,x.candidates,x.exactBet365,x.committeeApproved,x.handedOff,x.reviewReady,confidence.blockers]);}
function message(report={},confidence={}){
  const c=report.counts||{},h=report.reviewHandoff||{},x=confidence.counts||{},by=confidence.bySport||{},top=(report.candidates||[]).slice(0,3);
  const lines=[
    '🔬 <b>BETPRO AI — RAPID SPORTS FUNNEL</b>','',
    `ESPORTS: PRE <b>${n(c.prematchEsports)}</b> · LIVE <b>${n(c.liveEsports)}</b> · históricos <b>${n(c.settledEsports)}</b>`,
    `TENIS MESA: PRE <b>${n(c.prematchTableTennis)}</b> · LIVE <b>${n(c.liveTableTennis)}</b> · históricos <b>${n(c.settledTableTennis)}</b>`,
    `TT históricos con puntos explícitos: <b>${n(c.tableTennisPointHistoryUsable)}</b> / ${n(c.settledTableTennis)} · cobertura <b>${n(c.tableTennisPointHistoryCoveragePct)}%</b>`,
    `Mercados derivados vistos: <b>${n(c.derivedMarketsSeen)}</b>`,
    `Alias proveedor: Spread <b>${n(c.providerSpreadSeen)}</b> · Totals <b>${n(c.providerTotalsSeen)}</b>`,
    `TT Total Points: vistos <b>${n(c.totalPointsMarketsSeen)}</b> · evidence ready <b>${n(c.totalPointsEvidenceReady)}</b>`,
    `TT family+participante: grupos <b>${n(c.ttFamilyFallbackGroups)}</b> · evidence ready <b>${n(c.ttFamilyFallbackReady)}</b>`,
    `Esports juego+BO+participante: grupos <b>${n(c.esportsParticipantFallbackGroups)}</b> · evidence ready <b>${n(c.esportsParticipantFallbackReady)}</b>`,
    `TT Spread ambiguo observado/sin pick: <b>${n(c.ambiguousPointSpreadObserved)}</b>`,
    `Statistically ready: <b>${n(c.statisticallyReady)}</b> · LIVE ready: <b>${n(c.liveStatisticallyReady)}</b>`,
    `STRONG ≥62%: <b>${n(c.strong)}</b> · HIGH ≥68%: <b>${n(c.high)}</b>`,
    `Handoff derivados: candidatos <b>${n(h.candidatesReceived)}</b> · intentos <b>${n(h.attempts)}</b> · éxitos <b>${n(h.successful)}</b>`
  ];
  if(confidence?.at){
    lines.push('', '<b>Embudo confidence-first exacto</b>',
      `Eventos observados: <b>${n(x.observedEvents)}</b> · evidence evaluada <b>${n(x.evidenceEvaluated)}</b> · ready <b>${n(x.evidenceReady)}</b>`,
      `p&gt;50%: <b>${n(x.pAbove50)}</b> · cuota≥1.40: <b>${n(x.oddsAbove140)}</b> · EV&gt;0: <b>${n(x.positiveEV)}</b>`,
      `Candidatos: <b>${n(x.candidates)}</b> · Bet365 exacta: <b>${n(x.exactBet365)}</b> · comité/aprobación: <b>${n(x.committeeApproved)}</b>`,
      `Handoff: <b>${n(x.handedOff)}</b> · reviewReady: <b>${n(x.reviewReady)}</b>`,
      `Por deporte: esports observados <b>${n(by?.esports?.observedEvents)}</b> / hist <b>${n(by?.esports?.settledHistory)}</b> · TT observados <b>${n(by?.tableTennis?.observedEvents)}</b> / hist <b>${n(by?.tableTennis?.settledHistory)}</b>`);
  }
  const blockers=[...new Set([...(Array.isArray(h.blockers)?h.blockers:[]),...(Array.isArray(confidence?.blockers)?confidence.blockers:[])])];
  if(blockers.length)lines.push(`Bloqueos: <b>${esc(blockers.join(', '))}</b>`);
  if(top.length){lines.push('','<b>Top candidatos actuales</b>');for(const r of top){lines.push(`• ${esc(r.sport)} ${esc(r.phase)} · ${esc(r.home?.display||r.home?.name)} vs ${esc(r.away?.display||r.away?.name)} · ${esc(r.marketName)} ${esc(r.selection)} ${r.line??''} · @${r.odds??'?'} · p cons. ${r.fairProbabilityConservative?`${(Number(r.fairProbabilityConservative)*100).toFixed(1)}%`:'?'}`);}}
  if(!top.length)lines.push('','No hay candidato derivado listo en este ciclo. El mensaje muestra dónde se está quedando el embudo.');
  return lines.join('\n');
}
async function send(token,chatId,body){const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:body,parse_mode:'HTML',disable_web_page_preview:true})});let j={};try{j=await r.json();}catch{}return r.ok&&j?.ok===true?{ok:true,messageId:j?.result?.message_id??null}:{ok:false,status:r.status,error:text(j?.description)||'TELEGRAM_SEND_FAILED'};}
async function parsed(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
export async function sendRapidSportsDiagnostic(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,reason:'STORE_REQUIRED'};
  const [report,confidence]=await Promise.all([parsed(kv,STATUS_KEY),parsed(kv,CONFIDENCE_STATUS_KEY)]);
  if(!report&&!confidence)return{ok:false,reason:'RAPID_STATUS_MISSING'};
  const safeReport=report||{counts:{},reviewHandoff:{},candidates:[]},safeConfidence=confidence||{};
  const nowMs=Number(options.nowMs??Date.now()),fp=fingerprint(safeReport,safeConfidence),lastRaw=await kv.get(LAST_KEY);let last={};try{last=lastRaw?JSON.parse(lastRaw):{};}catch{}
  const elapsed=Number.isFinite(Date.parse(last.sentAt))?nowMs-Date.parse(last.sentAt):Infinity;
  const hasCandidate=(safeReport.candidates||[]).length>0||n(safeConfidence?.counts?.exactBet365)>0;
  if(last.fingerprint===fp&&!hasCandidate&&elapsed<60*60*1000)return{ok:true,skipped:'UNCHANGED_WITHIN_ONE_HOUR'};
  if(last.fingerprint===fp&&hasCandidate&&elapsed<15*60*1000)return{ok:true,skipped:'UNCHANGED_CANDIDATE_WITHIN_15_MIN'};
  const pairs=privateReviewTelegramCredentialPairs(env,{allowAlertFallback:true});if(!pairs.length)return{ok:false,reason:'TELEGRAM_DESTINATION_REQUIRED'};
  for(const p of pairs){const r=await send(p.token,p.chatId,message(safeReport,safeConfidence));if(r.ok){await kv.put(LAST_KEY,JSON.stringify({sentAt:new Date(nowMs).toISOString(),fingerprint:fp,messageId:r.messageId}),{expirationTtl:7*24*60*60});return{ok:true,messageId:r.messageId,counts:safeReport.counts,confidenceCounts:safeConfidence.counts,reviewHandoff:safeReport.reviewHandoff};}}
  return{ok:false,reason:'ALL_TELEGRAM_DESTINATIONS_FAILED'};
}
export {STATUS_KEY,CONFIDENCE_STATUS_KEY,LAST_KEY,fingerprint,message};
export default {sendRapidSportsDiagnostic};
