import { runVerifiedLiveRadarScan } from '../operations/live-radar-verified-scan.js';
import { fetchApiFootballLiveConsensus } from '../intelligence/api-football-live-odds-consensus.js';
import { fetchApiFootballLivePredictionEvidence } from '../intelligence/api-football-live-prediction-evidence.js';
import canonicalPipeline from './pick-pipeline-orchestrator.js';
import pickReviewHandoff from './pick-review-handoff.js';

const { orchestratePickPipeline }=canonicalPipeline;
const LIVE_STATE_KEY='scheduler:live-pick:state:v1';
const LIVE_AUDIT_KEY='scheduler:live-pick:audit:last:v1';
const LIVE_CRON_EXPRESSION='7,37 * * * *';
const DEFAULT_PEAK_INTERVAL_MINUTES=30;
const DEFAULT_DAY_INTERVAL_MINUTES=60;
const DEFAULT_OVERNIGHT_INTERVAL_MINUTES=120;
const DEFAULT_CANDIDATE_INTERVAL_MINUTES=15;

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function bounded(value,fallback,min,max){return Math.min(max,Math.max(min,Math.floor(finite(value)??fallback)));}
function nowIso(nowMs=Date.now()){return new Date(nowMs).toISOString();}
function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function enabled(env={}){return env.BETPRO_LIVE_CRON_ENABLED==='true'&&Boolean(text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY))&&Boolean(text(env.BETPRO_ODDS_API_IO_KEY));}
function madridHour(nowMs=Date.now()){return Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',hourCycle:'h23'}).format(new Date(nowMs)));}
function cadenceConfig(env={}){return{peakStartHour:bounded(env.BETPRO_LIVE_CRON_PEAK_START_HOUR_MADRID,17,0,23),peakEndHour:bounded(env.BETPRO_LIVE_CRON_PEAK_END_HOUR_MADRID,24,1,24),dayStartHour:bounded(env.BETPRO_LIVE_CRON_DAY_START_HOUR_MADRID,10,0,23),peakIntervalMinutes:bounded(env.BETPRO_LIVE_CRON_PEAK_INTERVAL_MINUTES,DEFAULT_PEAK_INTERVAL_MINUTES,15,120),dayIntervalMinutes:bounded(env.BETPRO_LIVE_CRON_DAY_INTERVAL_MINUTES,DEFAULT_DAY_INTERVAL_MINUTES,30,240),overnightIntervalMinutes:bounded(env.BETPRO_LIVE_CRON_OVERNIGHT_INTERVAL_MINUTES,DEFAULT_OVERNIGHT_INTERVAL_MINUTES,30,360),candidateIntervalMinutes:bounded(env.BETPRO_LIVE_CRON_CANDIDATE_INTERVAL_MINUTES,DEFAULT_CANDIDATE_INTERVAL_MINUTES,15,60)};}
function cadence(env={},state={},nowMs=Date.now()){
  const config=cadenceConfig(env),candidateActive=Number(state?.metrics?.picksReady||0)>0||state?.handoff?.reviewRequested===true,hour=madridHour(nowMs);
  const intervalMinutes=candidateActive?config.candidateIntervalMinutes:hour>=config.peakStartHour&&hour<config.peakEndHour?config.peakIntervalMinutes:hour>=config.dayStartHour&&hour<config.peakStartHour?config.dayIntervalMinutes:config.overnightIntervalMinutes;
  const mode=candidateActive?'candidate_follow_up':intervalMinutes===config.peakIntervalMinutes?'peak':intervalMinutes===config.dayIntervalMinutes?'day':'overnight';
  const lastRunAt=state?.finishedAt||null,lastRunMs=Date.parse(lastRunAt||''),nextEligibleMs=Number.isFinite(lastRunMs)?lastRunMs+intervalMinutes*60_000:nowMs;
  return{mode,intervalMinutes,lastRunAt,nextEligibleAt:new Date(nextEligibleMs).toISOString(),due:!Number.isFinite(lastRunMs)||nowMs>=nextEligibleMs};
}
async function readState(env={}){const kv=store(env);if(!kv?.get)return null;try{const raw=await kv.get(LIVE_STATE_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function write(env,key,value,ttl=60*60*24*30){const kv=store(env);if(kv?.put)await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
function bestRadarEvent(events=[]){return[...(Array.isArray(events)?events:[])].filter(event=>event?.radar?.bestVerifiedMarket?.selectionEligible===true).sort((left,right)=>Number(right?.radar?.bestVerifiedMarket?.expectedValue||0)-Number(left?.radar?.bestVerifiedMarket?.expectedValue||0)||Number(right?.radar?.bestVerifiedMarket?.edge||0)-Number(left?.radar?.bestVerifiedMarket?.edge||0)||Number(right?.radar?.bestVerifiedMarket?.opportunityScore||0)-Number(left?.radar?.bestVerifiedMarket?.opportunityScore||0))[0]||null;}
function liveStatsEvidence(event={}){const radar=event.radar||{},values=radar.values||{},coverage=radar.coverage||{};return{minute:Number(event.minute||0),sampleSize:Number(coverage.count||0),statistics:Array.isArray(radar.signals)?radar.signals:[],values,coverage,signalCount:Number(radar.signalCount||0),momentumScore:Number(radar.momentumScore||0),dominantSide:radar.dominantSide||null,source:'api-football-live-statistics'};}
function thesisFor(event={},candidate={}){const line=candidate.line===null||candidate.line===undefined?'':` ${candidate.line}`;return`La selección ${candidate.selection}${line} en ${candidate.market} mantiene una ventaja LIVE defendible: ${event.radar?.suggestedThesis||'la presión estadística actual es consistente'}, con ${Number(candidate.liveSignalCount||candidate.signalCount||event.radar?.signalCount||0)} señales, cuota Bet365 exacta y consenso de tres operadores todavía dentro de los límites de dispersión.`;}
function risksFor(event={},candidate={}){return[`El patrón LIVE puede cambiar tras una expulsión, sustitución o alteración táctica posterior al minuto ${Number(event.minute||0)}.`,`La cuota y la línea exacta pueden moverse; la selección deja de ser válida si cae por debajo del mínimo operativo o se suspende el mercado.`,`La probabilidad se estima con estadísticas del partido en curso y evidencia previa; un cambio brusco de eficacia puede invalidar la tesis.`];}
function canonicalLiveEvent(event={},consensus={},prediction={},nowMs=Date.now()){
  const candidate=event?.radar?.bestVerifiedMarket||{},bet365=consensus.quotes?.find(item=>text(item.bookmaker).toLowerCase()==='bet365'),modelProbability=finite(candidate.modelProbability),edge=finite(candidate.edge),expectedValue=finite(candidate.expectedValue),coverage=event?.radar?.coverage||{},dataQuality=Math.max(0,Math.min(100,Math.round((Number(coverage.count||0)/6)*70+Math.min(30,Number(prediction?.rawSummary?.homePlayed||0)+Number(prediction?.rawSummary?.awayPlayed||0))))),confidence=Math.max(0,Math.min(100,Number(candidate.opportunityScore||0))),risk=Math.max(15,Math.min(80,100-confidence)),selection=text(candidate.selection),market=text(candidate.market),thesis=thesisFor(event,candidate),risks=risksFor(event,candidate),observedAt=bet365?.timestamp||nowIso(nowMs);
  return{
    id:`live-${event.fixtureId}-${market}-${selection}-${candidate.line??'none'}`,
    eventId:String(event.fixtureId),fixtureId:String(event.fixtureId),sport:'football',competition:event.competition||null,competitionId:event.competitionId||null,
    homeTeam:event.homeTeam,awayTeam:event.awayTeam,homeTeamId:event.homeTeamId||null,awayTeamId:event.awayTeamId||null,kickoff:event.kickoff,status:'LIVE',type:'LIVE',minute:event.minute,scoreline:event.scoreline,
    market,selection,line:candidate.line??null,odd:Number(bet365?.decimalOdd||0),bookmaker:'Bet365',quoteTimestamp:observedAt,
    radarState:'OPPORTUNITY',ruleStatus:'PASSED',overallScore:confidence,confidence,risk,expectedEdge:edge===null?0:edge*100,expectedValue:expectedValue===null?0:expectedValue*100,dataQuality,modelProbabilityPct:modelProbability===null?null:modelProbability*100,fairOdd:modelProbability&&modelProbability>0?1/modelProbability:null,
    availableOdds:(consensus.quotes||[]).map(item=>({bookmaker:item.bookmaker,decimalOdd:item.decimalOdd,quoteTimestamp:item.timestamp,market,selection,line:candidate.line??null})),
    consensusTrace:{bookmakerCount:consensus.bookmakerCount,bookmakers:consensus.bookmakers,averageOdd:consensus.averageOdd,stddevPct:consensus.stddevPct,rangePct:consensus.rangePct,source:'api-football-live-plus-odds-api-io-bet365'},
    metricsSource:{mode:'market_consensus_v1',source:'verified_live_radar'},
    historicalContext:prediction.historical,
    sportingAnalysis:prediction.sporting,
    marketAnalysis:{market,selection,line:candidate.line??null,bookmakers:consensus.bookmakerCount,bet365Reference:{bookmaker:'Bet365',decimalOdd:Number(bet365?.decimalOdd||0),quoteTimestamp:observedAt},modelProbability,impliedProbability:finite(candidate.impliedProbability),edge,expectedValue,consensus:{stddevPct:consensus.stddevPct,rangePct:consensus.rangePct}},
    liveStats:liveStatsEvidence(event),
    sportingThesis:thesis,risks,
    newsIntelligence:{signals:[],reassessedAt:nowIso(nowMs)},
    entryCondition:`Mantener la línea ${candidate.line??'exacta'} y una cuota Bet365 no inferior al precio mínimo calculado en el informe privado.`,
    invalidationCondition:'Invalidar ante expulsión, mercado suspendido, línea distinta, estadísticas desactualizadas o caída material del ritmo que sostiene la tesis.',
    sourceFreshness:observedAt,
  };
}
function redactedState({startedAt,finishedAt,scan,consensus,prediction,pipeline,handoff,cadence:scanCadence,error=null}={}){return{version:'betpro-live-pick-cron-v1',startedAt,finishedAt,status:error?'completed_with_error':'completed',cadence:scanCadence,metrics:{liveFixturesReceived:Number(scan?.liveFixturesReceived||0),eventsAnalyzed:Number(scan?.eventsAnalyzed||0),bet365VerifiedCandidates:Number(scan?.verifiedCandidates?.length||0),threeBookmakerConsensus:consensus?.complete===true,predictionEvidence:prediction?.complete===true,picksReady:Number(pipeline?.picks?.length||0),bestPickPresent:Boolean(pipeline?.bestPick)},blockers:[...new Set([...(consensus?.blockers||[]),...(prediction?.blockers||[]),...(pipeline?.discarded||[]).flatMap(item=>item?.blockedReasons||[])])].slice(0,20),handoff:{attempted:handoff?.attempted===true,reviewRequested:handoff?.reviewRequested===true,messageReceiptPresent:handoff?.messageId!==null&&handoff?.messageId!==undefined,chatReceiptPresent:handoff?.chatId!==null&&handoff?.chatId!==undefined,idempotent:handoff?.idempotent===true},error:error?text(error).slice(0,160):null,safety:{humanReviewRequired:true,publicTelegram:false,x:false,betting:false,payments:false,telegramIdentifiersExposed:false,candidateDetailsExposed:false}};}
async function runLivePickCron({env={},controller={},nowMs=Date.now(),fetchImpl=globalThis.fetch,force=false}={}){
  const startedAt=nowIso(nowMs),previous=await readState(env),scanCadence=cadence(env,previous||{},nowMs);
  if(!enabled(env)){const result={ok:true,skipped:true,reason:'live_cron_disabled_or_unconfigured',cadence:scanCadence,safety:{humanReviewRequired:true}};await write(env,LIVE_AUDIT_KEY,{...result,at:startedAt});return result;}
  if(!force&&!scanCadence.due){const result={ok:true,skipped:true,reason:'adaptive_cadence',cadence:scanCadence,safety:{humanReviewRequired:true}};await write(env,LIVE_AUDIT_KEY,{...result,at:startedAt});return result;}
  try{
    const scan=await runVerifiedLiveRadarScan(env,{limit:8,nowMs,fetchImpl,rateLimitRetryDelayMs:0,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:2,emptyStatisticsAttempts:1});
    const event=bestRadarEvent(scan?.verifiedCandidates||[]);
    let consensus={complete:false,blockers:['LIVE_VERIFIED_CANDIDATE_REQUIRED'],quotes:[]},prediction={complete:false,blockers:['LIVE_VERIFIED_CANDIDATE_REQUIRED']},pipeline={ok:true,picks:[],bestPick:null,discarded:[]},handoff={ok:true,attempted:false,skipped:'no_best_pick'};
    if(event){
      const consensusResult=await fetchApiFootballLiveConsensus(env,event,{fetchImpl,nowMs});consensus=consensusResult.consensus;
      if(consensus.complete){
        const predictionResult=await fetchApiFootballLivePredictionEvidence(env,event,{fetchImpl});prediction=predictionResult.evidence;
        const canonical=canonicalLiveEvent(event,consensus,prediction,nowMs);
        pipeline=await orchestratePickPipeline([canonical]);
        handoff=await pickReviewHandoff.handoffBestPickToPrivateReview({env,bestPick:pipeline.bestPick,options:{now:nowIso(nowMs)}});
      }
    }
    const finishedAt=nowIso(nowMs),state=redactedState({startedAt,finishedAt,scan,consensus,prediction,pipeline,handoff,cadence:cadence(env,{finishedAt,metrics:{picksReady:pipeline.picks?.length||0},handoff},nowMs)});
    await write(env,LIVE_STATE_KEY,state);await write(env,LIVE_AUDIT_KEY,{...state,at:finishedAt});
    return{ok:true,skipped:false,scan,consensus,prediction,pipeline,handoff,state};
  }catch(error){const finishedAt=nowIso(nowMs),state=redactedState({startedAt,finishedAt,cadence:scanCadence,error:error?.message||error});await write(env,LIVE_STATE_KEY,state);await write(env,LIVE_AUDIT_KEY,{...state,at:finishedAt});return{ok:false,skipped:false,error:'LIVE_PICK_CRON_FAILED',state};}
}
async function livePickPublicStatus(env={},options={}){const state=await readState(env),nowMs=Number.isFinite(options.nowMs)?options.nowMs:Date.now(),last=Date.parse(state?.finishedAt||''),ageMinutes=Number.isFinite(last)?Math.max(0,Math.floor((nowMs-last)/60_000)):null,currentCadence=cadence(env,state||{},nowMs);return{ok:true,version:'betpro-public-live-pick-status-v1',enabled:enabled(env),status:state?.status||'not_run',lastRunAt:state?.finishedAt||null,ageMinutes,fresh:ageMinutes!==null&&ageMinutes<=currentCadence.intervalMinutes+15,cadence:currentCadence,metrics:state?.metrics||{liveFixturesReceived:0,eventsAnalyzed:0,bet365VerifiedCandidates:0,threeBookmakerConsensus:false,predictionEvidence:false,picksReady:0,bestPickPresent:false},blockers:state?.blockers||[],handoff:state?.handoff||{attempted:false,reviewRequested:false,messageReceiptPresent:false,chatReceiptPresent:false,idempotent:false},error:state?.error||null,safety:{readOnly:true,humanReviewRequired:true,telegramIdentifiersExposed:false,candidateDetailsExposed:false,publishes:false,betting:false,payments:false}};}

export{LIVE_STATE_KEY,LIVE_AUDIT_KEY,LIVE_CRON_EXPRESSION,DEFAULT_PEAK_INTERVAL_MINUTES,DEFAULT_DAY_INTERVAL_MINUTES,DEFAULT_OVERNIGHT_INTERVAL_MINUTES,DEFAULT_CANDIDATE_INTERVAL_MINUTES,enabled,madridHour,cadenceConfig,cadence,bestRadarEvent,liveStatsEvidence,thesisFor,risksFor,canonicalLiveEvent,redactedState,runLivePickCron,livePickPublicStatus};
export default{runLivePickCron,livePickPublicStatus};
