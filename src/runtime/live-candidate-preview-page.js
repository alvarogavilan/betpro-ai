import { preflight, selectedMarket, exactFreshQuotes, quoteAgeMs } from '../operations/ceo-live-candidate-gated-preview-v3.js';

const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const HEADERS={
  'content-type':'text/html; charset=utf-8',
  'cache-control':'no-store, max-age=0',
  'x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer'
};

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function escapeHtml(value){return text(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function rootSnapshot(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function sameSecret(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function bookmakerNames(quotes=[]){return[...new Set((Array.isArray(quotes)?quotes:[]).map(quote=>text(quote?.bookmaker)).filter(Boolean))];}
function pct(value){const n=finite(value);return n===null?'—':`${(n*100).toFixed(2)}%`;}
function price(value){const n=finite(value);return n===null?'—':n.toFixed(2);}
function rawSnapshotTime(snapshot={},root={}){return text(root.generatedAt||root.checkedAt||root.lastRunAt||root.observedAt||snapshot.generatedAt||snapshot.checkedAt||snapshot.lastRunAt)||null;}
function eventPool(root={}){
  const source=[...(Array.isArray(root.verifiedCandidates)?root.verifiedCandidates:[]),...(Array.isArray(root.candidates)?root.candidates:[]),...(Array.isArray(root.events)?root.events:[])];
  const seen=new Set(),events=[];
  for(const event of source){
    if(!event||typeof event!=='object')continue;
    const key=text(event.fixtureId)||`${text(event.homeTeam)}|${text(event.awayTeam)}|${text(event.minute)}`;
    if(!key||seen.has(key))continue;
    seen.add(key);events.push(event);
  }
  return events;
}
function firstObject(values=[]){return(Array.isArray(values)?values:[]).find(value=>value&&typeof value==='object')||null;}
function nearestMarket(event={}){const radar=event?.radar||{};return selectedMarket(event)||firstObject(radar.recommendedMarkets)||firstObject(radar.rankedMarkets)||null;}
function rawEventScore(event={}){
  const radar=event?.radar||{},selected=nearestMarket(event),quotes=Array.isArray(radar.prefetchedConsensusQuotes)?radar.prefetchedConsensusQuotes:[];
  const bet365=Boolean(selected?.bet365Quote)||quotes.some(quote=>normalize(quote?.bookmaker)==='bet365');
  const quoted=Array.isArray(radar?.marketCoverage?.quoted)?radar.marketCoverage.quoted.length:0;
  const recommended=Array.isArray(radar.recommendedMarkets)?radar.recommendedMarkets.length:0;
  const signals=finite(radar.signalCount)??0,minute=finite(event.minute)??0,playable=minute>=8&&minute<=80;
  return (bet365?100000:0)+(selected?10000:0)+(quoted*1000)+(recommended*100)+(signals*10)+(playable?5:0)+(minute/100);
}
function nearestVisibleEvent(root={}){return eventPool(root).sort((left,right)=>rawEventScore(right)-rawEventScore(left))[0]||null;}
function eventBlocker(event={},fallback='NO_VALUE_ELIGIBLE_LIVE_CANDIDATE'){
  const radar=event?.radar||{},coverage=text(radar?.marketCoverage?.blocker);
  if(coverage)return coverage;
  const blockers=Array.isArray(radar.blockers)?radar.blockers.map(text).filter(Boolean):[];
  if(blockers.length)return blockers[0];
  if(text(event.statisticsError))return 'LIVE_STATS_MISSING';
  return text(fallback)||'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE';
}
function blockerLabel(code){return({
  NO_VERIFIED_LIVE_SNAPSHOT:'No existe todavía un snapshot LIVE verificable.',
  NO_VALUE_ELIGIBLE_LIVE_CANDIDATE:'Hay actividad LIVE, pero todavía no existe un mercado candidato con Value verificable.',
  LIVE_STATS_MISSING:'El partido LIVE existe, pero todavía faltan estadísticas suficientes para construir una señal defendible.',
  LIVE_MARKET_QUOTES_REQUIRED:'El partido existe, pero todavía faltan cuotas exactas utilizables para el mercado candidato.',
  LIVE_MARKET_SIGNAL_REQUIRED:'Hay partido y datos, pero todavía no existe una señal de mercado defendible.',
  ODDS_API_IO_RATE_LIMITED:'El proveedor de cuotas LIVE está temporalmente limitado; el partido se conserva pero no se inventan precios.',
  BET365_LIVE_EVENT_NOT_FOUND:'El partido existe en el radar, pero todavía no se ha emparejado de forma exacta con Bet365.',
  BET365_VERIFICATION_REQUIRED:'Falta verificar Bet365 para el mercado exacto.',
  BET365_EXACT_QUOTE_REQUIRED:'Falta una cuota Bet365 exacta para el mismo mercado, selección, línea y periodo.',
  BET365_QUOTE_OLDER_THAN_60S:'La cuota Bet365 existe pero ya no cumple la frescura LIVE.',
  THREE_BOOKMAKER_CONSENSUS_REQUIRED:'Bloqueo legado: en LIVE Bet365 exacta y fresca es el único requisito duro de número de bookmakers; las casas pares son auxiliares.',
  MINIMUM_LIVE_EDGE_REQUIRED:'El candidato existe, pero su edge no alcanza el mínimo interno.',
  MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED:'El candidato existe, pero su EV no alcanza el mínimo interno.',
  CEO_LIVE_PRICE_BELOW_USEFUL_FLOOR:'La cuota está por debajo del suelo operativo configurado.',
  FULL_REVIEW_PENDING:'El candidato supera el preview técnico, pero aún no ha completado evidencia, comité y revisión humana.'
})[text(code)]||text(code)||'Bloqueo no informado';}

export function summarizeLiveCandidateSnapshot(snapshot={},env={},nowMs=Date.now()){
  const root=rootSnapshot(snapshot),gate=preflight(root,env,nowMs);
  const gatedEvent=gate?.event||null,event=gatedEvent||nearestVisibleEvent(root),rawObservation=!gatedEvent&&Boolean(event);
  if(!event){
    return{
      visible:false,approved:false,previewGatePassed:false,rawObservation:false,
      blocker:gate?.reason||'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE',
      blockerText:blockerLabel(gate?.reason||'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE'),
      snapshotAt:rawSnapshotTime(snapshot,root),safety:{betting:false,publish:false,humanReviewRequired:true}
    };
  }
  const selected=gatedEvent?(gate?.selected||selectedMarket(event)||null):nearestMarket(event);
  const quotes=selected?exactFreshQuotes(event,selected):[];
  const bet365=quotes.find(quote=>normalize(quote?.bookmaker)==='bet365')||selected?.bet365Quote||null;
  const quoteBookmakers=bookmakerNames(quotes);
  if(bet365&&!quoteBookmakers.some(bookmaker=>normalize(bookmaker)==='bet365'))quoteBookmakers.unshift('Bet365');
  const bet365AgeMs=gatedEvent?(gate?.ageMs??(bet365?quoteAgeMs(bet365,nowMs):null)):(bet365?quoteAgeMs(bet365,nowMs):null);
  const blocker=gatedEvent?(gate?.ok===true?'FULL_REVIEW_PENDING':gate?.reason||'UNKNOWN_LIVE_BLOCKER'):eventBlocker(event,gate?.reason);
  return{
    visible:true,
    approved:false,
    previewGatePassed:gatedEvent&&gate?.ok===true,
    rawObservation,
    blocker,
    blockerText:blockerLabel(blocker),
    snapshotAt:rawSnapshotTime(snapshot,root),
    fixtureId:text(event.fixtureId)||null,
    competition:text(event.competition)||null,
    homeTeam:text(event.homeTeam)||null,
    awayTeam:text(event.awayTeam)||null,
    minute:finite(event.minute),
    scoreline:text(event.scoreline)||null,
    market:text(selected?.market||selected?.name)||null,
    selection:text(selected?.selection)||null,
    line:finite(selected?.line),
    period:text(selected?.period)||'live',
    edge:finite(gatedEvent?(gate?.edge??selected?.edge):selected?.edge),
    expectedValue:finite(gatedEvent?(gate?.expectedValue??selected?.expectedValue):selected?.expectedValue),
    bookmakerCount:finite(gatedEvent?gate?.bookmakerCount:null)??quoteBookmakers.length,
    minimumBookmakersRequired:finite(gatedEvent?gate?.minimumBookmakersRequired:null)??1,
    bookmakers:quoteBookmakers,
    bet365:{
      verified:Boolean(bet365),
      price:finite(gatedEvent?(gate?.price??bet365?.decimalOdd??bet365?.price):(bet365?.decimalOdd??bet365?.price)),
      timestamp:text(bet365?.timestamp||bet365?.quoteTimestamp)||null,
      ageSeconds:bet365AgeMs===null?null:Math.floor(bet365AgeMs/1000)
    },
    safety:{betting:false,publish:false,humanReviewRequired:true}
  };
}

async function readSnapshot(env={}){
  if(!env?.LIVE_KV?.get)return null;
  try{const raw=await env.LIVE_KV.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}
}
function response(body,status=200){return new Response(body,{status,headers:HEADERS});}
function loginPage(error=''){
  return response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BetPro LIVE candidato</title><style>${style()}</style></head><body><main><div class="eyebrow">BETPRO AI · CEO PRIVATE</div><h1>LIVE más cercano</h1><div class="warning"><b>NO ES UN PICK APROBADO.</b><br>Esta pantalla enseña candidatos incompletos para diagnóstico interno. No publica, no apuesta y no sustituye la revisión humana.</div><form method="post"><label>Token administrativo</label><input name="token" type="password" autocomplete="off" required><button>Ver candidato LIVE actual</button>${error?`<p class="error">${escapeHtml(error)}</p>`:''}</form></main></body></html>`);
}
function metric(label,value){return`<article><span>${escapeHtml(label)}</span><strong>${escapeHtml(value??'—')}</strong></article>`;}
function candidatePage(data={}){
  const title=data.visible?`${data.homeTeam||'Local'} vs ${data.awayTeam||'Visitante'}`:'Sin LIVE visible';
  const status=data.previewGatePassed?'PREVIEW SUPERADO · REVISIÓN COMPLETA PENDIENTE':data.rawObservation?'LIVE OBSERVADO · AÚN SIN VALUE COMPLETO':'CANDIDATO NO APROBADO';
  const bookmakerText=data.bookmakers?.length?data.bookmakers.join(', '):'Sin profundidad exacta registrada';
  return response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BetPro LIVE candidato</title><style>${style()}</style></head><body><main><div class="eyebrow">BETPRO AI · CEO PRIVATE · SOLO LECTURA</div><h1>${escapeHtml(title)}</h1><div class="warning"><b>${escapeHtml(status)}</b><br>NO ES un pick autorizado para apostar o publicar. El estado oficial solo cambia al completar todos los filtros y la revisión humana.</div>${data.visible?`<div class="metrics">${metric('Competición',data.competition||'—')}${metric('Minuto',data.minute===null?'—':`${data.minute}'`)}${metric('Marcador',data.scoreline||'—')}${metric('Mercado',data.market||'Aún sin mercado candidato')}${metric('Selección',data.selection||'—')}${metric('Línea',data.line??'—')}${metric('Periodo',data.period||'live')}${metric('Bet365',data.bet365?.verified?price(data.bet365.price):'Todavía no exacta')}${metric('Edad Bet365',data.bet365?.ageSeconds===null?'—':`${data.bet365.ageSeconds}s`)}${metric('Cuotas exactas · Bet365 obligatoria',`${data.bookmakerCount??0}/${data.minimumBookmakersRequired??1}`)}${metric('Edge',pct(data.edge))}${metric('EV',pct(data.expectedValue))}</div><section><h2>Bloqueador actual</h2><div class="blocker"><b>${escapeHtml(data.blocker)}</b><p>${escapeHtml(data.blockerText)}</p></div><h2>Casas exactas observadas</h2><p>${escapeHtml(bookmakerText)}</p><h2>Snapshot</h2><p>${escapeHtml(data.snapshotAt||'Hora no registrada')}</p></section>`:`<section><div class="blocker"><b>${escapeHtml(data.blocker)}</b><p>${escapeHtml(data.blockerText)}</p></div><p>No existe todavía ningún fixture LIVE dentro del snapshot persistido. El sistema no inventará uno para rellenar esta pantalla.</p></section>`}<p class="foot">Esta vista no realiza requests nuevos a Bet365, odds-api.io ni API-Football.</p><p><a href="/live/ceo-centre">Volver al CEO Centre</a></p></main></body></html>`);
}
function style(){return`*{box-sizing:border-box}body{margin:0;background:#07101b;color:#f1f6fb;font-family:system-ui,-apple-system,sans-serif}main{max-width:760px;margin:auto;padding:22px}.eyebrow{color:#8fa9c4;font-size:.78rem;font-weight:800;letter-spacing:.12em}h1{font-size:clamp(2rem,8vw,4rem);line-height:1;margin:.45em 0}h2{font-size:1rem;color:#b8c9db;margin-top:22px}.warning,.blocker,form,section{border:1px solid #3d526b;border-radius:16px;padding:16px;margin:14px 0;background:#0d1928}.warning{border-color:#a66d20;background:#32240e}.blocker{border-color:#9d4545;background:#2b1518}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.metrics article{background:#0d1928;border:1px solid #334b64;border-radius:13px;padding:12px}.metrics span{display:block;color:#94a8bc;font-size:.78rem}.metrics strong{display:block;font-size:1.1rem;margin-top:4px;word-break:break-word}label{font-weight:800}input,button{width:100%;padding:14px;border-radius:11px;border:1px solid #405a75;margin-top:9px;font:inherit}input{background:#071321;color:white}button{font-weight:900}.error{color:#ff9b9b}.foot{color:#8fa2b5;font-size:.82rem}a{color:#9cd0ff}@media(max-width:520px){.metrics{grid-template-columns:1fr}}`;}

export async function liveCandidatePreviewPageResponse(request,env={}){
  if(request.method==='GET')return loginPage();
  if(request.method!=='POST')return response('Método no permitido',405);
  let form;try{form=await request.formData();}catch{return loginPage('Formulario inválido.');}
  const token=text(form.get('token'));
  if(!sameSecret(token,env.BETPRO_ADMIN_TOKEN))return loginPage('Token incorrecto.');
  const snapshot=await readSnapshot(env);
  if(!snapshot)return candidatePage({visible:false,approved:false,previewGatePassed:false,rawObservation:false,blocker:'NO_VERIFIED_LIVE_SNAPSHOT',blockerText:blockerLabel('NO_VERIFIED_LIVE_SNAPSHOT'),safety:{betting:false,publish:false,humanReviewRequired:true}});
  return candidatePage(summarizeLiveCandidateSnapshot(snapshot,env,Date.now()));
}

export{SNAPSHOT_KEY,blockerLabel,bookmakerNames,eventPool,nearestVisibleEvent,eventBlocker};
export default{liveCandidatePreviewPageResponse,summarizeLiveCandidateSnapshot};