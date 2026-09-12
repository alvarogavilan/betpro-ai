import { committeeFor, analysisOnly } from '../orchestration/rapid-sports-private-review.js';
import { runLiveDirectPublicationV2 } from './live-direct-publication-v2.js';

const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const safe=v=>text(v).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function display(v={}){return text(v.display||v.name||v.nickname);}
function candidateRecord(candidate={},nowMs=Date.now()){
  const committee=committeeFor(candidate,nowMs),capturedAt=candidate.capturedAt||candidate.exactBet365VerifiedAt||new Date(nowMs).toISOString();
  const recordId=safe(`rapid-live:${candidate.eventId}:${candidate.marketName}:${candidate.selection}:${candidate.line??'na'}:${capturedAt}`);
  return{schemaVersion:7,recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:text(candidate.eventId),market:text(candidate.marketName),selection:text(candidate.selection),odds:num(candidate.odds),observedAt:capturedAt,proposalStatus:'LIVE_AUTOMATIC_POLICY',evidenceHash:safe(`${candidate.sourceModel}:${candidate.eventId}:${candidate.marketName}:${candidate.selection}:${candidate.line??''}`),publication:{homeTeam:display(candidate.home),awayTeam:display(candidate.away),competition:text(candidate.competition),kickoff:candidate.startsAt||null,minute:num(candidate.minute),score:text(candidate.score),live:true,status:'LIVE',market:text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??'',odds:num(candidate.odds),bookmaker:'Bet365',modelProbability:num(candidate.fairProbabilityConservative??candidate.modelProbability),impliedProbability:num(candidate.marketImpliedProbability)??(num(candidate.odds)?1/num(candidate.odds):null),edge:num(candidate.edge),expectedValue:num(candidate.ev),fairOdds:num(candidate.fairProbabilityConservative)>0?1/num(candidate.fairProbabilityConservative):null,dataQuality:num(candidate?.evidence?.samples),sportsThesis:committee.thesis,bet365Verified:candidate.exactBet365Verified===true,committeeApproved:committee.approved===true,committee,evidence:{historical:candidate.evidence||{},sporting:{sport:candidate.sport,format:candidate.format,competition:candidate.competition,home:display(candidate.home),away:display(candidate.away),selection:candidate.selection,phase:'LIVE'},market:{bookmaker:'Bet365',market:candidate.marketName,selection:candidate.selection,line:candidate.line,decimalOdd:candidate.odds,capturedAt,exactVerified:true,verifiedAt:candidate.exactBet365VerifiedAt||null}},evidenceReference:text(candidate.sourceModel||'RAPID_DERIVED_MARKET_EMPIRICAL_V3')},outcome:null,closingOdds:null,clv:null,externalEffectsExecuted:false,humanReviewRequired:false,humanReviewApproved:false,automaticLivePolicy:true,telegram:{sent:false,reviewRequested:false},x:{sent:false},auditTrail:[{event:'RAPID_LIVE_AUTOMATIC_CANDIDATE',at:new Date(nowMs).toISOString(),committeeApproved:committee.approved===true,publicationLane:'LIVE_DIRECT_V2',exactBet365Verified:candidate.exactBet365Verified===true}]};
}
export async function publishRapidLiveCandidatesDirect(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,attempted:false,blockers:['LIVE_KV_REQUIRED'],results:[]};
  const raw=await kv.get(STATUS_KEY);if(!raw)return{ok:true,attempted:false,skipped:'NO_RAPID_STATUS',results:[]};
  let report;try{report=JSON.parse(raw);}catch{return{ok:false,attempted:false,blockers:['RAPID_STATUS_INVALID'],results:[]};}
  const verified=Array.isArray(report.exactVerifiedCandidates)?report.exactVerifiedCandidates:[];
  const nowMs=Number(options.nowMs??Date.now()),candidates=verified.filter(c=>c.exactBet365Verified===true&&text(c.phase).toUpperCase()==='LIVE'&&c.status==='DERIVED_CONFIDENCE_CANDIDATE'&&!analysisOnly(c)).sort((a,b)=>(num(b.fairProbabilityConservative)??0)-(num(a.fairProbabilityConservative)??0));
  if(!verified.length)return{ok:true,attempted:false,skipped:'NO_EXACT_BET365_VERIFIED_CANDIDATES',candidates:0,staged:[],publication:null};
  const staged=[];
  for(const candidate of candidates.slice(0,8)){
    const committee=committeeFor(candidate,nowMs);if(!committee.approved){staged.push({eventId:candidate.eventId,attempted:false,blockers:committee.vetoes});continue;}
    const record=candidateRecord(candidate,nowMs),key=`betpro:shadow:picks:${record.recordId}`,existing=await kv.get(key);
    if(!existing){await kv.put(key,JSON.stringify(record));staged.push({eventId:candidate.eventId,recordId:record.recordId,staged:true});continue;}
    let stored=record;try{stored=JSON.parse(existing);}catch{}
    if(stored.state==='LIVE_AUTO_TELEGRAM_SENT'){staged.push({eventId:candidate.eventId,recordId:stored.recordId,staged:false,duplicate:true});continue;}
    if(stored.state==='LIVE_AUTO_CANDIDATE'){
      stored={...stored,state:'SHADOW_PENDING_HUMAN_REVIEW',humanReviewRequired:false,automaticLivePolicy:true,publication:{...(stored.publication||{}),bet365Verified:true},auditTrail:[...(Array.isArray(stored.auditTrail)?stored.auditTrail:[]),{event:'RAPID_LIVE_V2_STATE_MIGRATION',at:new Date(nowMs).toISOString(),exactBet365Verified:true}]};
      await kv.put(key,JSON.stringify(stored));
    }
    staged.push({eventId:candidate.eventId,recordId:stored.recordId,staged:true});
  }
  const publication=await runLiveDirectPublicationV2(env,{...options,nowMs});
  return{ok:publication?.ok!==false,attempted:publication?.processed>0,candidates:candidates.length,staged,publication};
}
export {candidateRecord,STATUS_KEY};
export default {publishRapidLiveCandidatesDirect};
