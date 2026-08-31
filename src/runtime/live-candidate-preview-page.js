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
function blockerLabel(code){return({
  NO_VERIFIED_LIVE_SNAPSHOT:'No existe todavía un snapshot LIVE verificable.',
  NO_VALUE_ELIGIBLE_LIVE_CANDIDATE:'Hay actividad LIVE, pero todavía no existe un mercado candidato con Value verificable.',
  BET365_EXACT_QUOTE_REQUIRED:'Falta una cuota Bet365 exacta para el mismo mercado, selección, línea y periodo.',
  BET365_QUOTE_OLDER_THAN_60S:'La cuota Bet365 existe pero ya no cumple la frescura LIVE.',
  THREE_BOOKMAKER_CONSENSUS_REQUIRED:'Bet365 está presente, pero todavía no hay 3 bookmakers exactos para el mismo mercado.',
  MINIMUM_LIVE_EDGE_REQUIRED:'El candidato existe, pero su edge no alcanza el mínimo interno.',
  MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED:'El candidato existe, pero su EV no alcanza el mínimo interno.',
  CEO_LIVE_PRICE_BELOW_USEFUL_FLOOR:'La cuota está por debajo del suelo operativo configurado.',
  FULL_REVIEW_PENDING:'El candidato supera el preview técnico, pero aún no ha completado evidencia, comité y revisión humana.'
})[text(code)]||text(code)||'Bloqueo no informado';}

export function summarizeLiveCandidateSnapshot(snapshot={},env={},nowMs=Date.now()){
  const root=rootSnapshot(snapshot);
  const gate=preflight(root,env,nowMs);
  const event=gate?.event||null;
  if(!event){
    return{
      visible:false,approved:false,previewGatePassed:false,
      blocker:gate?.reason||'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE',
      blockerText:blockerLabel(gate?.reason||'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE'),
      snapshotAt:rawSnapshotTime(snapshot,root),safety:{betting:false,publish:false,humanReviewRequired:true}
    };
  }
  const selected=gate?.selected||selectedMarket(event)||null;
  const quotes=selected?exactFreshQuotes(event,selected):[];
  const bet365=quotes.find(quote=>normalize(quote?.bookmaker)==='bet365')||selected?.bet365Quote||null;
  const quoteBookmakers=bookmakerNames(quotes);
  const bet365AgeMs=gate?.ageMs??(bet365?quoteAgeMs(bet365,nowMs):null);
  const blocker=gate?.ok===true?'FULL_REVIEW_PENDING':gate?.reason||'UNKNOWN_LIVE_BLOCKER';
  return{
    visible:true,
    approved:false,
    previewGatePassed:gate?.ok===true,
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
    edge:finite(gate?.edge??selected?.edge),
    expectedValue:finite(gate?.expectedValue??selected?.expectedValue),
    bookmakerCount:finite(gate?.bookmakerCount)??quoteBookmakers.length,
    minimumBookmakersRequired:finite(gate?.minimumBookmakersRequired)??3,
    bookmakers:quoteBookmakers,
    bet365:{
      verified:Boolean(bet365),
      price:finite(gate?.price??bet365?.decimalOdd??bet365?.price),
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
  const title=data.visible?`${data.homeTeam||'Local'} vs ${data.awayTeam||'Visitante'}`:'Sin candidato visible';
  const status=data.previewGatePassed?'PREVIEW SUPERADO · REVISIÓN COMPLETA PENDIENTE':'CANDIDATO NO APROBADO';
  const bookmakerText=data.bookmakers?.length?data.bookmakers.join(', '):'Sin profundidad exacta registrada';
  return response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BetPro LIVE candidato</title><style>${style()}</style></head><body><main><div class="eyebrow">BETPRO AI · CEO PRIVATE · SOLO LECTURA</div><h1>${escapeHtml(title)}</h1><div class="warning"><b>${escapeHtml(status)}</b><br>NO ES un pick autorizado para apostar o publicar. El estado oficial solo cambia al completar todos los filtros y la revisión humana.</div>${data.visible?`<div class="metrics">${metric('Competición',data.competition||'—')}${metric('Minuto',data.minute===null?'—':`${data.minute}'`)}${metric('Marcador',data.scoreline||'—')}${metric('Mercado',data.market||'—')}${metric('Selección',data.selection||'—')}${metric('Línea',data.line??'—')}${metric('Periodo',data.period||'live')}${metric('Bet365',data.bet365?.verified?price(data.bet365.price):'No exacta')}${metric('Edad Bet365',data.bet365?.ageSeconds===null?'—':`${data.bet365.ageSeconds}s`)}${metric('Bookmakers',`${data.bookmakerCount??0}/${data.minimumBookmakersRequired??3}`)}${metric('Edge',pct(data.edge))}${metric('EV',pct(data.expectedValue))}</div><section><h2>Bloqueador actual</h2><div class="blocker"><b>${escapeHtml(data.blocker)}</b><p>${escapeHtml(data.blockerText)}</p></div><h2>Casas exactas observadas</h2><p>${escapeHtml(bookmakerText)}</p><h2>Snapshot</h2><p>${escapeHtml(data.snapshotAt||'Hora no registrada')}</p></section>`:`<section><div class="blocker"><b>${escapeHtml(data.blocker)}</b><p>${escapeHtml(data.blockerText)}</p></div><p>El sistema no inventará un partido para rellenar esta pantalla.</p></section>`}<p class="foot">Esta vista no realiza requests nuevos a Bet365, odds-api.io ni API-Football.</p><p><a href="/live/ceo-centre">Volver al CEO Centre</a></p></main></body></html>`);
}
function style(){return`*{box-sizing:border-box}body{margin:0;background:#07101b;color:#f1f6fb;font-family:system-ui,-apple-system,sans-serif}main{max-width:760px;margin:auto;padding:22px}.eyebrow{color:#8fa9c4;font-size:.78rem;font-weight:800;letter-spacing:.12em}h1{font-size:clamp(2rem,8vw,4rem);line-height:1;margin:.45em 0}h2{font-size:1rem;color:#b8c9db;margin-top:22px}.warning,.blocker,form,section{border:1px solid #3d526b;border-radius:16px;padding:16px;margin:14px 0;background:#0d1928}.warning{border-color:#a66d20;background:#32240e}.blocker{border-color:#9d4545;background:#2b1518}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.metrics article{background:#0d1928;border:1px solid #334b64;border-radius:13px;padding:12px}.metrics span{display:block;color:#94a8bc;font-size:.78rem}.metrics strong{display:block;font-size:1.1rem;margin-top:4px;word-break:break-word}label{font-weight:800}input,button{width:100%;padding:14px;border-radius:11px;border:1px solid #405a75;margin-top:9px;font:inherit}input{background:#071321;color:white}button{font-weight:900}.error{color:#ff9b9b}.foot{color:#8fa2b5;font-size:.82rem}a{color:#9cd0ff}@media(max-width:520px){.metrics{grid-template-columns:1fr}}`;}

export async function liveCandidatePreviewPageResponse(request,env={}){
  if(request.method==='GET')return loginPage();
  if(request.method!=='POST')return response('Método no permitido',405);
  let form;try{form=await request.formData();}catch{return loginPage('Formulario inválido.');}
  const token=text(form.get('token'));
  if(!sameSecret(token,env.BETPRO_ADMIN_TOKEN))return loginPage('Token incorrecto.');
  const snapshot=await readSnapshot(env);
  if(!snapshot)return candidatePage({visible:false,approved:false,previewGatePassed:false,blocker:'NO_VERIFIED_LIVE_SNAPSHOT',blockerText:blockerLabel('NO_VERIFIED_LIVE_SNAPSHOT'),safety:{betting:false,publish:false,humanReviewRequired:true}});
  return candidatePage(summarizeLiveCandidateSnapshot(snapshot,env,Date.now()));
}

export{SNAPSHOT_KEY,blockerLabel,bookmakerNames};
export default{liveCandidatePreviewPageResponse,summarizeLiveCandidateSnapshot};
