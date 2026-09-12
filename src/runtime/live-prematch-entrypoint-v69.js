import runtime from './live-prematch-entrypoint-v68.js';
import {buildDerivedRapidSportsReport} from '../intelligence/rapid-sports-derived-market-evidence.js';
import {verifyRapidSportsCandidates} from '../operations/rapid-sports-exact-quote-gate.js';
import {handoffRapidSportsCandidates} from '../orchestration/rapid-sports-private-review.js';
import {sendPrematchPipelineDiagnostic} from '../operations/prematch-pipeline-telegram-diagnostic.js';
import {buildPrematchReviewRadar,readPrematchReviewRadarStatus} from '../operations/prematch-review-radar.js';
import {runCeoOneShotBroadcast,STATUS_KEY as CEO_BROADCAST_STATUS_KEY} from '../operations/ceo-one-shot-broadcast-20260912.js';
import {Bet365LiveStreamDurableObject} from './bet365-live-stream-durable-object.js';

// !!! DURABLE OBJECT EXPORT -- DO NOT DROP ON THE NEXT VERSION BUMP !!!
// wrangler.toml's [[durable_objects.bindings]] (added once Cloudflare Workers Paid + odds-api.io
// websocket access are both active) binds directly to whatever file wrangler.toml's `main` points
// to -- currently this one. Any future live-prematch-entrypoint-vNN.js that replaces this file as
// `main` MUST re-export Bet365LiveStreamDurableObject by name, or the binding silently breaks the
// entire production deploy. tests/runtime/bet365-live-stream-durable-object-export-guard.test.js
// enforces this by resolving wrangler.toml's real `main` field and asserting the export exists.

const STATUS_KEY='operations:rapid-sports-confidence-force:v1';
const LAST_KEY='operations:rapid-sports-confidence-force:last-run:v1';
const MIN_INTERVAL_MS=10*60*1000;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function read(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function put(env,key,value,ttl=172800){try{await store(env)?.put?.(key,typeof value==='string'?value:JSON.stringify(value),{expirationTtl:ttl});}catch{}}
function promotableCandidate(row={}){
  const p=Number(row?.fairProbabilityConservative),odds=Number(row?.odds),edge=Number(row?.edge),ev=Number(row?.ev);
  return Number.isFinite(p)&&p>0.50&&Number.isFinite(odds)&&odds>=1.40&&Number.isFinite(edge)&&edge>0&&Number.isFinite(ev)&&ev>0&&row?.evidence?.evidenceReady===true;
}
async function verifyByPhase(env,candidates=[],nowMs=Date.now()){
  const live=candidates.filter(r=>String(r?.phase||'').toUpperCase()==='LIVE');
  const prematch=candidates.filter(r=>String(r?.phase||'').toUpperCase()!=='LIVE');
  const [liveExact,prematchExact]=await Promise.all([
    live.length?verifyRapidSportsCandidates(env,live,{nowMs,maxAgeMs:60_000}):Promise.resolve({passed:[],failed:[]}),
    prematch.length?verifyRapidSportsCandidates(env,prematch,{nowMs,maxAgeMs:900_000}):Promise.resolve({passed:[],failed:[]})
  ]);
  return{passed:[...liveExact.passed,...prematchExact.passed],failed:[...liveExact.failed,...prematchExact.failed]};
}
async function runConfidenceFirstRapidReview(env={},nowMs=Date.now()){
  const kv=store(env);let last=0;try{last=Number(await kv?.get?.(LAST_KEY))||0;}catch{}
  if(nowMs-last<MIN_INTERVAL_MS)return{ok:true,skipped:true,reason:'MIN_INTERVAL_NOT_ELAPSED',lastRunAt:last?new Date(last).toISOString():null};
  await put(env,LAST_KEY,String(nowMs));
  let report;try{report=await buildDerivedRapidSportsReport(env,{nowMs,minTrain:30,minHoldout:10});}
  catch(error){const status={ok:false,at:new Date(nowMs).toISOString(),error:String(error?.message||error)};await put(env,STATUS_KEY,status);return status;}
  const reported=Array.isArray(report?.candidates)?report.candidates:[];
  const candidates=reported.filter(promotableCandidate);
  let exactResult;try{exactResult=await verifyByPhase(env,candidates,nowMs);}
  catch(error){exactResult={passed:[],failed:candidates.map(candidate=>({...candidate,exactBet365:{blockers:['EXACT_GATE_EXCEPTION']}})),error:String(error?.message||error)};}
  const exact=exactResult.passed||[];
  let handoff;try{handoff=await handoffRapidSportsCandidates(env,exact,{nowMs,limit:6});}
  catch(error){handoff={ok:false,attempted:true,error:String(error?.message||error),results:[]};}
  const c=report?.counts||{},watch=Array.isArray(report?.watch)?report.watch:[],groups=watch.flatMap(row=>Array.isArray(row?.groups)?row.groups:[]),readyGroups=groups.filter(group=>group?.evidenceReady===true);
  const blockers=[];
  if(!watch.length)blockers.push('NO_SUPPORTED_DERIVED_MARKET_OBSERVED');
  else if(!readyGroups.length)blockers.push('DERIVED_MARKETS_OBSERVED_BUT_HISTORY_NOT_READY');
  else if(!candidates.length)blockers.push('NO_DERIVED_MARKET_PASSES_CONFIDENCE_PRICE_AND_POSITIVE_VALUE_GATES');
  else if(!exact.length)blockers.push('NO_CANDIDATE_PASSES_EXACT_BET365_GATE');
  else if(!handoff?.results?.some?.(r=>r?.reviewRequested===true||r?.persisted===true))blockers.push('EXACT_CANDIDATE_AWAITING_OR_BLOCKED_BY_HANDOFF');
  const status={ok:true,at:new Date(nowMs).toISOString(),engine:'RAPID_DERIVED_MARKET_EMPIRICAL_V11',policy:'CONFIDENCE_FIRST_VALUE_SECOND',thresholds:{minimumOdds:1.40,minimumProbability:'>0.50',minimumEdge:'>0',minimumExpectedValue:'>0',minTrain:30,minHoldout:10,maxPrematchQuoteAgeSeconds:900,maxLiveQuoteAgeSeconds:60},counts:{observedEvents:Number(c.prematchEsports||0)+Number(c.prematchTableTennis||0)+Number(c.liveEsports||0)+Number(c.liveTableTennis||0),evidenceEvaluated:groups.length,evidenceReady:readyGroups.length,pAbove50:reported.filter(r=>Number(r?.fairProbabilityConservative)>0.50).length,oddsAbove140:reported.filter(r=>Number(r?.odds)>=1.40).length,positiveEV:reported.filter(r=>Number(r?.ev)>0&&Number(r?.edge)>0).length,candidates:candidates.length,exactBet365:exact.length,exactBet365Blocked:Number(exactResult.failed?.length||0),committeeApproved:Number(handoff?.results?.filter?.(r=>r?.ok===true||r?.persisted===true||r?.reviewRequested===true)?.length||0),handedOff:Number(handoff?.results?.filter?.(r=>r?.attempted===true)?.length||0),reviewReady:Number(handoff?.results?.filter?.(r=>r?.reviewRequested===true||r?.persisted===true)?.length||0),derivedMarketsSeen:Number(c.derivedMarketsSeen||0),statisticallyReady:Number(c.statisticallyReady||0)},bySport:{esports:{prematchObserved:Number(c.prematchEsports||0),liveObserved:Number(c.liveEsports||0),settledHistory:Number(c.settledEsports||0)},tableTennis:{prematchObserved:Number(c.prematchTableTennis||0),liveObserved:Number(c.liveTableTennis||0),settledHistory:Number(c.settledTableTennis||0),pointHistoryUsable:Number(c.tableTennisPointHistoryUsable||0)}},blockers,handoff,exactBlocked:(exactResult.failed||[]).slice(0,10).map(r=>({eventId:r.eventId,sport:r.sport,phase:r.phase,marketName:r.marketName,selection:r.selection,line:r.line,odds:r.odds,blockers:r?.exactBet365?.blockers||[]})),topCandidates:candidates.slice(0,10).map(r=>({eventId:r.eventId,sport:r.sport,phase:r.phase,competition:r.competition,home:r.home,away:r.away,marketName:r.marketName,marketKind:r.marketKind,selection:r.selection,line:r.line,odds:r.odds,ageSeconds:r.ageSeconds,fairProbabilityConservative:r.fairProbabilityConservative,edge:r.edge,ev:r.ev,evidence:r.evidence})),safety:{noFabricatedOdds:true,noFabricatedProbability:true,matchWinnerAnalysisOnlyStillEnforced:true,humanReviewRequiredForPrematch:true,automaticBetting:false}};
  await put(env,STATUS_KEY,status);return status;
}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-confidence-force')return read(env,STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));if(path==='/health/prematch-review-radar')return readPrematchReviewRadarStatus(env).then(status=>json({ok:Boolean(status),status},status?200:404));if(path==='/health/ceo-one-shot-broadcast')return read(env,CEO_BROADCAST_STATUS_KEY).then(status=>json({ok:Boolean(status),status},status?200:404));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){const base=runtime.scheduled(controller,env,ctx);const extra=Promise.resolve(base).catch(()=>null).then(()=>runCeoOneShotBroadcast(env,Date.now())).catch(()=>null).then(()=>runConfidenceFirstRapidReview(env,Date.now())).catch(()=>null).then(()=>buildPrematchReviewRadar(env,{nowMs:Date.now(),maxRows:100})).catch(()=>null).then(()=>sendPrematchPipelineDiagnostic(env,{nowMs:Date.now()})).catch(()=>null);if(ctx?.waitUntil){ctx.waitUntil(extra);return base;}return extra;}
};
export{runConfidenceFirstRapidReview,verifyByPhase,promotableCandidate,STATUS_KEY,LAST_KEY,MIN_INTERVAL_MS,Bet365LiveStreamDurableObject};
