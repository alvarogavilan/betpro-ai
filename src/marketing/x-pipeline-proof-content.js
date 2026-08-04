const DEFAULT_BASE_URL='https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';
const text=(value)=>String(value??'').trim();
const number=(value,fallback=0)=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;};
const object=(value)=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};

function compactBlocker(value){
  const code=text(value).toUpperCase();
  if(!code)return null;
  const labels={
    INSUFFICIENT_BOOKMAKERS:'faltan casas suficientes para contrastar el precio',
    API_FOOTBALL_RATE_LIMITED:'el proveedor LIVE está temporalmente limitado',
    MISSING_HISTORICAL_EVIDENCE:'falta evidencia histórica suficiente',
    MISSING_SPORTING_EVIDENCE:'falta evidencia deportiva suficiente',
    MISSING_MARKET_EVIDENCE:'falta evidencia de mercado suficiente',
    INTELLIGENCE_EVIDENCE_JOIN_REQUIRED:'la evidencia todavía no está completa',
    NO_BEST_PICK:'ningún candidato supera todos los filtros',
    ALL_PICKS_BLOCKED:'ningún candidato supera todos los filtros'
  };
  return labels[code]||code.toLowerCase().replaceAll('_',' ');
}

function laneSnapshot(raw={}){
  const lane=object(raw);
  return{
    received:number(lane.eventsReceived,number(lane.fixturesReceived)),
    analyzed:number(lane.eventsAnalyzed,number(lane.fixturesIdentityMatched)),
    rejected:number(lane.opportunitiesRejected,number(lane.rejected)),
    accepted:number(lane.opportunitiesAccepted,number(lane.accepted)),
    blocker:text(lane.nearestBlocker||lane.blocker||lane.reason)||null,
    lastRun:text(lane.lastRun||lane.lastRunAt||lane.at)||null
  };
}

function freshnessMs(status={}){
  const candidates=[status.observedAt,status.generatedAt,status.updatedAt,status.at,status?.observability?.observedAt];
  const parsed=candidates.map(Date.parse).filter(Number.isFinite);
  return parsed.length?Date.now()-Math.max(...parsed):null;
}

function buildProofContent(status={},slot=18){
  const lanes=object(status.pickLanes);
  const prematch=laneSnapshot(lanes.prematch);
  const live=laneSnapshot(lanes.live);
  const totalReceived=prematch.received+live.received;
  const totalRejected=prematch.rejected+live.rejected;
  const totalAccepted=prematch.accepted+live.accepted;
  const active=live.received>0?{name:'LIVE',...live}:{name:'PREMATCH',...prematch};
  const blocker=compactBlocker(active.blocker||prematch.blocker||live.blocker);
  if(totalReceived<=0&&!blocker)return null;

  if(slot===21){
    const content=`📋 CIERRE TRANSPARENTE BETPRO AI\n\nHoy el sistema recibió ${totalReceived} eventos, aceptó ${totalAccepted} y descartó ${totalRejected}. ${blocker?`Bloqueo principal: ${blocker}. `:''}No publicamos una entrada solo para llenar el canal. Sigue el proceso real. #BetProAI`;
    return{content,evidenceReference:`betpro-runtime:pick-status:daily-proof:${totalReceived}:${totalAccepted}:${totalRejected}`};
  }

  if(active.name==='LIVE'&&active.received>0){
    const content=`🚨 RADAR LIVE REAL\n\nBetPro AI está siguiendo ${active.received} evento${active.received===1?'':'s'} en directo. ${active.rejected>0?`${active.rejected} oportunidad${active.rejected===1?'':'es'} ya descartada${active.rejected===1?'':'s'}. `:''}${blocker?`Ahora mismo: ${blocker}. `:''}Seguimos solo si precio y partido coinciden. #FutbolEnDirecto`;
    return{content,evidenceReference:`betpro-runtime:live-status:${active.received}:${active.rejected}:${active.blocker||'clear'}`};
  }

  const content=`🔎 RADAR PREMATCH REAL\n\nHoy BetPro AI ha recibido ${prematch.received} evento${prematch.received===1?'':'s'} y ha descartado ${prematch.rejected} oportunidad${prematch.rejected===1?'':'es'}. ${blocker?`Motivo principal: ${blocker}. `:''}Filtrar también es aportar valor. Sigue la cuenta para ver qué supera el proceso. #Futbol`;
  return{content,evidenceReference:`betpro-runtime:prematch-status:${prematch.received}:${prematch.rejected}:${prematch.blocker||'clear'}`};
}

export async function readPublicPipelineProof(env={},options={}){
  const fetchImpl=options.fetchImpl||globalThis.fetch;
  if(typeof fetchImpl!=='function')return{ok:false,reason:'fetch_unavailable'};
  const base=text(env.BETPRO_PUBLIC_BASE_URL)||DEFAULT_BASE_URL;
  let response;
  try{response=await fetchImpl(`${base.replace(/\/$/,'')}/api/operations/pick-status`,{headers:{accept:'application/json'}});}catch{return{ok:false,reason:'pick_status_fetch_failed'};}
  if(!response?.ok)return{ok:false,reason:'pick_status_http_error',httpStatus:Number(response?.status||0)};
  let status;
  try{status=await response.json();}catch{return{ok:false,reason:'pick_status_invalid_json'};}
  const age=freshnessMs(status);
  if(age!==null&&age>6*60*60*1000)return{ok:false,reason:'pick_status_stale',ageMs:age};
  return{ok:true,status};
}

export async function buildVerifiedPipelinePost(env={},slot=18,options={}){
  const proof=await readPublicPipelineProof(env,options);
  if(!proof.ok)return{ok:false,...proof};
  const post=buildProofContent(proof.status,slot);
  if(!post||post.content.length>280)return{ok:false,reason:'pipeline_proof_not_publishable'};
  return{ok:true,...post,strategy:'VERIFIED_PIPELINE_PROOF'};
}

export{buildProofContent,compactBlocker,laneSnapshot,DEFAULT_BASE_URL};
export default{buildVerifiedPipelinePost,readPublicPipelineProof};
