import {handoffBestPickToPrivateReview,proposalFromCanonicalPick} from './pick-review-handoff.js';
import {persistShadowPickRecord} from '../operations/shadow-pick-ledger-exact.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const SENT_PREFIX='operations:rapid-sports-private-review:sent:v3:';
const APPROVABLE_STATUSES=new Set(['DERIVED_CONFIDENCE_CANDIDATE','EXACT_BET365_VERIFIED_CANDIDATE']);
function display(p={}){return text(p.display||p.name||p.nickname);}
function phaseOf(candidate={}){return text(candidate.phase).toUpperCase()==='LIVE'?'LIVE':'PREMATCH';}
function ageLimit(candidate={}){return phaseOf(candidate)==='LIVE'?60:900;}
function observedAt(candidate={}){return candidate?.exactBet365?.verified?.capturedAt||candidate.capturedAt||null;}
function observationAge(candidate={},nowMs=Date.now()){const t=Date.parse(observedAt(candidate)||'');return Number.isFinite(t)?Math.max(0,(Number(nowMs)-t)/1000):Infinity;}
function realBet365Observation(candidate={},nowMs=Date.now()){
  const sourceOk=candidate?.exactBet365?.ok===true||candidate?.bet365MirrorObserved===true||lower(candidate.bookmaker)==='bet365';
  const odds=num(candidate.odds),age=observationAge(candidate,nowMs);
  return sourceOk&&odds!==null&&odds>=1.40&&age<=ageLimit(candidate);
}
function analysisOnly(candidate={}){return /(^|\s)(ml|moneyline|match winner|winner|1x2|h2h|result)(\s|$)/i.test(`${text(candidate.marketName)} ${text(candidate.family)}`);}
function sourceEvidence(candidate={}){
  const e=candidate.evidence||{},validation=e.validation||{},holdout=e.holdout||validation.holdout||{};
  const historical={sourceModel:text(candidate.sourceModel||e.sourceModel||e.scope||'RAPID_SPORTS_EVIDENCE'),samples:num(e.samples??validation.samples),trainSamples:num(e?.train?.samples??validation?.train?.samples),holdoutSamples:num(e?.holdout?.samples??holdout.samples),holdoutAccuracy:num(holdout.accuracy??holdout.hitRate),holdoutBrier:num(holdout.brier),holdoutLogLoss:num(holdout.logLoss),homeMatches:num(e.homeMatches),awayMatches:num(e.awayMatches),evidenceReady:e.evidenceReady===true};
  const sporting={sport:candidate.sport,format:candidate.format,competition:candidate.competition,home:display(candidate.home),away:display(candidate.away),selection:candidate.selection,phase:phaseOf(candidate)};
  const market={bookmaker:'Bet365',market:candidate.marketName,selection:candidate.selection,line:candidate.line,decimalOdd:candidate.odds,modelProbability:num(candidate.modelProbability??candidate.fairProbabilityConservative),fairProbabilityConservative:num(candidate.fairProbabilityConservative),impliedProbability:num(candidate.marketImpliedProbability)??(num(candidate.odds)?1/num(candidate.odds):null),edge:num(candidate.edge),expectedValue:num(candidate.ev),capturedAt:observedAt(candidate),bet365MirrorObserved:candidate.bet365MirrorObserved===true,exactBet365Verified:candidate?.exactBet365?.ok===true};
  return{historical,sporting,market};
}
function committeeFor(candidate={},nowMs=Date.now()){
  const p=num(candidate.fairProbabilityConservative??candidate.modelProbability),edge=num(candidate.edge),ev=num(candidate.ev),odds=num(candidate.odds),age=observationAge(candidate,nowMs),phase=phaseOf(candidate),mirrorOk=realBet365Observation(candidate,nowMs);
  const risks=['La estimación estadística puede fallar aunque el histórico esté validado.','En deportes rápidos el precio y el estado del encuentro pueden cambiar en segundos.','La fuerza reciente de jugadores/equipos puede cambiar más rápido que la muestra histórica.'];
  const vetoes=[];
  if(analysisOnly(candidate))vetoes.push('MATCH_WINNER_ANALYSIS_ONLY_POLICY');
  if(!candidate?.evidence?.evidenceReady)vetoes.push('HISTORICAL_EVIDENCE_NOT_READY');
  if(!mirrorOk)vetoes.push('FRESH_BET365_MIRROR_OBSERVATION_REQUIRED');
  if(odds===null||odds<1.40)vetoes.push('MIN_ODDS_1_40_REQUIRED');
  if(p===null||p<=0.5)vetoes.push('MODEL_PROBABILITY_NOT_ABOVE_50');
  if(edge===null||edge<=0)vetoes.push('POSITIVE_EDGE_REQUIRED');
  if(ev===null||ev<=0)vetoes.push('POSITIVE_EV_SAFETY_BELT_REQUIRED');
  const thesis=`${display(candidate.home)} vs ${display(candidate.away)} (${text(candidate.competition)}), ${phase}: ${text(candidate.selection)} en ${text(candidate.marketName)} a referencia Bet365 ${odds?.toFixed?.(2)||odds}. Probabilidad conservadora ${(Number(p||0)*100).toFixed(1)}%, muestra histórica ${num(candidate?.evidence?.samples)||0}, observación de mercado de hace ${Number.isFinite(age)?age.toFixed(0):'?'}s. La selección se prioriza por evidencia y probabilidad; el EV se usa solo como control para evitar precio matemáticamente negativo.`;
  return{approved:vetoes.length===0,vetoes,thesis,risks,strengths:['Observación real del mirror Bet365 dentro de la ventana de frescura.','Probabilidad conservadora respaldada por histórico train/holdout.','Precio con edge y EV positivos como cinturón de seguridad, no como criterio principal.']};
}
function canonicalRapidSportsPick(candidate={},nowMs=Date.now()){
  const committee=committeeFor(candidate,nowMs),evidence=sourceEvidence(candidate),at=observedAt(candidate)||new Date(nowMs).toISOString(),p=num(candidate.fairProbabilityConservative??candidate.modelProbability),odds=num(candidate.odds),edge=num(candidate.edge),ev=num(candidate.ev),phase=phaseOf(candidate);
  const sampleCount=num(evidence.historical.samples??evidence.historical.holdoutSamples)||1;
  return{id:`rapid-${text(candidate.eventId)}-${text(candidate.marketName)}-${text(candidate.selection)}-${candidate.line??'na'}`,eventId:text(candidate.eventId),competition:text(candidate.competition),generatedAt:new Date(nowMs).toISOString(),fixture:{home:display(candidate.home),away:display(candidate.away),kickoff:candidate.startsAt,status:phase==='LIVE'?'LIVE':'PRE_MATCH',live:phase==='LIVE'},market:{name:text(candidate.marketName),family:analysisOnly(candidate)?'match_winner':text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??null},odds:{referenceBookmaker:'Bet365',referenceBookmakerVerified:realBet365Observation(candidate,nowMs),referenceBookmakerOdd:odds,price:odds,referenceBookmakerOddTimestamp:at},intelligence:{modelProbability:p,edge,expectedValue:ev,fairOdds:p&&p>0?1/p:null,dataQualityPct:Math.max(1,Math.min(100,sampleCount)),confidencePct:p?Math.max(1,Math.min(99,p*100)):null},committee,dossier:{eventId:text(candidate.eventId),competition:text(candidate.competition),market:text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??null,committee,evidence:{historical:evidence.historical,sporting:evidence.sporting,market:evidence.market,currentTeamNews:{status:'NOT_APPLICABLE_RAPID_SPORTS'}}},source:{opportunity:{...candidate,sportingThesis:committee.thesis,risks:committee.risks,historicalContext:evidence.historical,sportingAnalysis:evidence.sporting,marketAnalysis:evidence.market,currentTeamNewsEvidence:{status:'NOT_APPLICABLE_RAPID_SPORTS'},modelProbability:p,edge,expectedValue:ev}}};
}
function candidateKey(c={}){return [c.eventId,c.marketName,c.selection,c.line??'',phaseOf(c)].map(v=>encodeURIComponent(text(v).toLowerCase())).join('|');}
async function recentlyDelivered(env,candidate){try{return Boolean(await store(env)?.get?.(`${SENT_PREFIX}${candidateKey(candidate)}`));}catch{return false;}}
async function markDelivered(env,candidate){try{await store(env)?.put?.(`${SENT_PREFIX}${candidateKey(candidate)}`,'1',{expirationTtl:phaseOf(candidate)==='LIVE'?1800:21600});}catch{}}
function approvableCandidate(candidate={}){return APPROVABLE_STATUSES.has(text(candidate.status).toUpperCase())&&!analysisOnly(candidate);}
async function persistPrematchForAutomaticPublication(env={},pick={},nowMs=Date.now()){
  const now=new Date(nowMs).toISOString(),built=proposalFromCanonicalPick(pick,{now,env});
  if(!built?.ok)return{ok:false,attempted:true,stage:'validation',blockers:built?.blockers||['RAPID_PREMATCH_VALIDATION_FAILED'],persisted:false,reviewRequested:false,automaticPublicationPending:false};
  const persisted=await persistShadowPickRecord(env,{proposal:built.proposal,evidenceHash:built.evidenceHash,now});
  const duplicate=Array.isArray(persisted?.blockers)&&persisted.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
  if(!persisted?.persisted&&!duplicate)return{ok:false,attempted:true,stage:'shadow_ledger',blockers:persisted?.blockers||['SHADOW_PICK_PERSIST_FAILED'],persisted:false,reviewRequested:false,automaticPublicationPending:false,exactQuoteVerification:persisted?.exactQuoteVerification};
  return{ok:true,attempted:true,stage:'zero_touch_shadow_ready',persisted:persisted?.persisted===true||duplicate,idempotent:duplicate,reviewRequested:false,automaticPublicationPending:true,recordId:persisted?.record?.recordId||null,key:persisted?.key||null,state:persisted?.record?.state||'SHADOW_PENDING_HUMAN_REVIEW',exactQuoteVerification:persisted?.exactQuoteVerification};
}
async function handoffRapidSportsCandidates(env={},candidates=[],options={}){
  const nowMs=Number(options.nowMs??Date.now()),all=Array.isArray(candidates)?candidates:[],rows=all.filter(approvableCandidate).sort((a,b)=>(num(b.fairProbabilityConservative)??0)-(num(a.fairProbabilityConservative)??0)||(num(b?.evidence?.samples)??0)-(num(a?.evidence?.samples)??0)),results=[];
  for(const candidate of rows.slice(0,Math.max(1,Math.min(6,Number(options.limit)||3)))){
    if(await recentlyDelivered(env,candidate)){results.push({eventId:candidate.eventId,sport:candidate.sport,phase:phaseOf(candidate),attempted:false,skipped:'RECENTLY_DELIVERED'});continue;}
    const pick=canonicalRapidSportsPick(candidate,nowMs);
    if(pick.committee.approved!==true){results.push({eventId:candidate.eventId,sport:candidate.sport,phase:phaseOf(candidate),attempted:false,blockers:pick.committee.vetoes});continue;}
    const result=phaseOf(candidate)==='PREMATCH'
      ?await persistPrematchForAutomaticPublication(env,pick,nowMs).catch(error=>({ok:false,attempted:true,error:text(error?.message||error),reviewRequested:false,automaticPublicationPending:false}))
      :await handoffBestPickToPrivateReview({env,bestPick:pick,options:{now:new Date(nowMs).toISOString()}}).catch(error=>({ok:false,attempted:true,error:text(error?.message||error)}));
    if(result?.ok===true&&(result?.reviewRequested===true||result?.persisted===true))await markDelivered(env,candidate);
    results.push({eventId:candidate.eventId,sport:candidate.sport,phase:phaseOf(candidate),marketName:candidate.marketName,selection:candidate.selection,line:candidate.line,odds:candidate.odds,probability:candidate.fairProbabilityConservative,...result});
  }
  return{ok:results.some(r=>r.ok),attempted:results.some(r=>r.attempted),candidatesSupplied:all.length,candidatesReceived:rows.length,filteredStatuses:[...new Set(all.filter(c=>!approvableCandidate(c)).map(c=>text(c?.status)||'NO_STATUS'))],results};
}
const handoffRapidSportsExactCandidates=handoffRapidSportsCandidates;
export{SENT_PREFIX,APPROVABLE_STATUSES,phaseOf,observationAge,realBet365Observation,analysisOnly,sourceEvidence,committeeFor,canonicalRapidSportsPick,candidateKey,approvableCandidate,persistPrematchForAutomaticPublication,handoffRapidSportsCandidates,handoffRapidSportsExactCandidates};
export default{handoffRapidSportsCandidates,handoffRapidSportsExactCandidates};