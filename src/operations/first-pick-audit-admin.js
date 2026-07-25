const CACHE_KEY='feed:ingestion:last-preview:v1';
const AUDIT_VERSION='first-pick-audit-v85';
const H={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function unique(values){return[...new Set((Array.isArray(values)?values:[]).flat().map(text).filter(Boolean))];}
function tokenFrom(request){const bearer=text(request?.headers?.get?.('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request?.headers?.get?.('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function validBet365(item={}){const odd=finite(item?.bet365Reference?.decimalOdd??item?.bet365Reference?.odd);const bookmaker=text(item?.bet365Reference?.bookmaker||item?.bookmaker||item?.provider).toLowerCase();const at=text(item?.bet365Reference?.quoteTimestamp||item?.quoteTimestamp);return bookmaker==='bet365'&&odd!==null&&odd>1&&!!at&&!Number.isNaN(Date.parse(at));}
function evidencePresent(item={},kind){const evidence=item?.intelligenceEvidence||item?.evidence||{};const direct=item?.[`${kind}Evidence`];const value=evidence?.[kind]??direct;return value!==undefined&&value!==null&&value!==false&&(typeof value!=='object'||Object.keys(value).length>0);}
function reasonCodes(item={}){return unique([item?.blockedReasons,item?.reasonCodes,item?.committee?.vetoes,item?.committeeDecision?.vetoes,item?.rejectionReasons]);}
function stage(name,status,reason=null,details={}){return{name,status,reason:text(reason)||null,...details};}
function reasonMatches(codes,pattern){return codes.find(code=>pattern.test(code))||null;}
function candidateIdentity(item={},index=0){return text(item.opportunityId||item.pickId||item.id)||`candidate-${index+1}`;}
function candidateLabel(item={}){const home=text(item.homeTeam||item.home),away=text(item.awayTeam||item.away);return home&&away?`${home} vs ${away}`:text(item.match||item.eventId||item.opportunityId)||'Candidato sin etiqueta';}
function candidateAudit(item={},index=0,{isPick=false,isBest=false}={}){
  const codes=reasonCodes(item);
  const bet365Reason=reasonMatches(codes,/BET365|BOOKMAKER|QUOTE|EXACT_MARKET|MARKET_IDENTITY/i);
  const statsReason=reasonMatches(codes,/LIVE_STAT|STATISTIC|API_FOOTBALL|FIXTURE/i);
  const historicalReason=reasonMatches(codes,/HISTORICAL/i);
  const sportingReason=reasonMatches(codes,/SPORTING/i);
  const marketReason=reasonMatches(codes,/MARKET_EVIDENCE|INTELLIGENCE_EVIDENCE_JOIN_REQUIRED/i);
  const valueReason=reasonMatches(codes,/VALUE|EDGE|EXPECTED_VALUE|PROBABILITY|EV/i);
  const committeeReason=reasonMatches(codes,/COMMITTEE|VETO|REJECTED/i);
  const pending=/PENDING_HUMAN_REVIEW|SHADOW_PENDING_HUMAN_REVIEW/i.test(text(item.status||item.state||item.reviewState));
  const stages=[
    stage('INGESTION','PASSED',null,{eventId:text(item.eventId)||null}),
    stage('BET365',validBet365(item)?'PASSED':'FAILED',bet365Reason||'BET365_REFERENCE_REQUIRED',{bookmaker:text(item?.bet365Reference?.bookmaker||item.bookmaker||item.provider)||null,quoteTimestamp:text(item?.bet365Reference?.quoteTimestamp||item.quoteTimestamp)||null}),
    stage('LIVE_STATISTICS',statsReason?'FAILED':(item.liveStatistics||item.statisticsEvidence||item.liveStats?'PASSED':'UNKNOWN'),statsReason),
    stage('HISTORICAL_EVIDENCE',historicalReason?'FAILED':(evidencePresent(item,'historical')?'PASSED':'UNKNOWN'),historicalReason),
    stage('SPORTING_EVIDENCE',sportingReason?'FAILED':(evidencePresent(item,'sporting')?'PASSED':'UNKNOWN'),sportingReason),
    stage('MARKET_EVIDENCE',marketReason?'FAILED':(evidencePresent(item,'market')?'PASSED':'UNKNOWN'),marketReason),
    stage('VALUE',valueReason?'FAILED':(finite(item.expectedValue??item.evPct)!==null&&finite(item.expectedEdge??item.edgePct)!==null?'PASSED':'UNKNOWN'),valueReason,{expectedValue:finite(item.expectedValue??item.evPct),expectedEdge:finite(item.expectedEdge??item.edgePct)}),
    stage('COMMITTEE',committeeReason?'FAILED':(isPick||isBest||item.committee?.approved===true?'PASSED':'UNKNOWN'),committeeReason),
    stage('PENDING_HUMAN_REVIEW',pending||isPick||isBest?'PASSED':'UNKNOWN',pending||isPick||isBest?null:'NOT_REACHED')
  ];
  const firstFailure=stages.find(item=>item.status==='FAILED')||null;
  const passed=stages.filter(item=>item.status==='PASSED').length;
  return{
    rank:index+1,
    candidateId:candidateIdentity(item,index),
    label:candidateLabel(item),
    market:text(item.market||item.family)||null,
    selection:text(item.selection)||null,
    odd:finite(item.currentOdd??item.entryOdd??item.odd??item?.bet365Reference?.decimalOdd),
    firstFailure:firstFailure?{stage:firstFailure.name,reason:firstFailure.reason}:null,
    reasonCodes:codes,
    progress:{passed,total:stages.length,percent:Math.round((passed/stages.length)*100)},
    stages
  };
}
function buildFirstPickAudit(result={}){
  const picks=Array.isArray(result.picks)?result.picks:[];
  const blocked=Array.isArray(result.blocked)?result.blocked:[];
  const source=[...picks,...blocked];
  if(result.bestPick&&!source.includes(result.bestPick))source.unshift(result.bestPick);
  const seen=new Set();
  const candidates=[];
  for(const item of source){const id=candidateIdentity(item,candidates.length);if(seen.has(id))continue;seen.add(id);candidates.push(candidateAudit(item,candidates.length,{isPick:picks.includes(item),isBest:item===result.bestPick}));}
  candidates.sort((a,b)=>b.progress.percent-a.progress.percent||a.rank-b.rank).forEach((item,index)=>{item.rank=index+1;});
  const blockerCounts={};
  for(const candidate of candidates){const blocker=candidate.firstFailure?.reason;if(blocker)blockerCounts[blocker]=(blockerCounts[blocker]||0)+1;}
  const dominantBlocker=Object.entries(blockerCounts).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]||null;
  const nearest=candidates[0]||null;
  return{
    ok:true,
    version:AUDIT_VERSION,
    generatedAt:new Date().toISOString(),
    pipeline:{source:text(result.source)||null,startedAt:text(result.startedAt||result.fetchedAt)||null,completedAt:text(result.completedAt)||null,ready:result.ready===true,providerError:text(result?.metrics?.providerError)||null,eventsReceived:finite(result.eventsReceived),opportunitiesAccepted:finite(result.opportunitiesAccepted),opportunitiesRejected:finite(result.opportunitiesRejected)},
    summary:{candidates:candidates.length,picksReady:picks.length+(result.bestPick&&!picks.includes(result.bestPick)?1:0),dominantBlocker:dominantBlocker?dominantBlocker[0]:null,dominantBlockerCount:dominantBlocker?dominantBlocker[1]:0,nearestCandidateId:nearest?.candidateId||null,nearestProgressPercent:nearest?.progress?.percent??null},
    nearestCandidate:nearest,
    candidates,
    rejectionReasons:result.rejectionReasons||{},
    globalBlockers:unique(result.blockers),
    safety:{readOnly:true,thresholdsChanged:false,decisionLogicChanged:false,automaticBetting:false,payments:false,humanReviewRequired:true}
  };
}
async function readCachedPipeline(env={}){if(!env?.LIVE_KV?.get)return null;try{return await env.LIVE_KV.get(CACHE_KEY,{type:'json'});}catch{return null;}}
async function handleFirstPickAuditAdmin(request,env={}){
  if(request.method!=='GET')return new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:H});
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return new Response(JSON.stringify({ok:false,error:'unauthorized'}),{status:401,headers:H});
  const result=await readCachedPipeline(env);
  if(!result)return new Response(JSON.stringify({ok:false,error:'FIRST_PICK_AUDIT_NOT_AVAILABLE',cacheKey:CACHE_KEY}),{status:404,headers:H});
  return new Response(JSON.stringify(buildFirstPickAudit(result),null,2),{headers:H});
}

export{CACHE_KEY,AUDIT_VERSION,validBet365,evidencePresent,reasonCodes,candidateAudit,buildFirstPickAudit,readCachedPipeline,handleFirstPickAuditAdmin};
export default{handleFirstPickAuditAdmin};
