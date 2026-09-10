import { committeeFor, analysisOnly } from '../orchestration/rapid-sports-private-review.js';
import { publishLiveShadowRecord } from './live-direct-publication-policy.js';

const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const safe=v=>text(v).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function display(v={}){return text(v.display||v.name||v.nickname);}
function candidateRecord(candidate={},nowMs=Date.now()){
  const committee=committeeFor(candidate,nowMs),capturedAt=candidate.capturedAt||new Date(nowMs).toISOString();
  const recordId=safe(`rapid-live:${candidate.eventId}:${candidate.marketName}:${candidate.selection}:${candidate.line??'na'}:${capturedAt}`);
  return{schemaVersion:7,recordId,state:'LIVE_AUTO_CANDIDATE',fixtureId:text(candidate.eventId),market:text(candidate.marketName),selection:text(candidate.selection),odds:num(candidate.odds),observedAt:capturedAt,proposalStatus:'LIVE_AUTOMATIC_POLICY',evidenceHash:safe(`${candidate.sourceModel}:${candidate.eventId}:${candidate.marketName}:${candidate.selection}:${candidate.line??''}`),publication:{homeTeam:display(candidate.home),awayTeam:display(candidate.away),competition:text(candidate.competition),kickoff:candidate.startsAt||null,minute:num(candidate.minute),score:text(candidate.score),live:true,status:'LIVE',market:text(candidate.marketName),selection:text(candidate.selection),line:candidate.line??'',odds:num(candidate.odds),bookmaker:'Bet365',modelProbability:num(candidate.fairProbabilityConservative??candidate.modelProbability),impliedProbability:num(candidate.marketImpliedProbability)??(num(candidate.odds)?1/num(candidate.odds):null),edge:num(candidate.edge),expectedValue:num(candidate.ev),fairOdds:num(candidate.fairProbabilityConservative)>0?1/num(candidate.fairProbabilityConservative):null,dataQuality:num(candidate?.evidence?.samples),sportsThesis:committee.thesis,bet365Verified:candidate.bet365MirrorObserved===true&&text(candidate.bookmaker).toLowerCase()==='bet365',committeeApproved:committee.approved===true,committee,evidence:{historical:candidate.evidence||{},sporting:{sport:candidate.sport,format:candidate.format,competition:candidate.competition,home:display(candidate.home),away:display(candidate.away),selection:candidate.selection,phase:'LIVE'},market:{bookmaker:'Bet365',market:candidate.marketName,selection:candidate.selection,line:candidate.line,decimalOdd:candidate.odds,capturedAt}},evidenceReference:text(candidate.sourceModel||'RAPID_DERIVED_MARKET_EMPIRICAL_V3')},outcome:null,closingOdds:null,clv:null,externalEffectsExecuted:false,humanReviewRequired:false,humanReviewApproved:false,automaticLivePolicy:true,automaticLiveAuthorizedBy:'CEO',telegram:{sent:false,reviewRequested:false},x:{sent:false},auditTrail:[{event:'RAPID_LIVE_AUTOMATIC_CANDIDATE',at:new Date(nowMs).toISOString(),committeeApproved:committee.approved===true}]};
}
export async function publishRapidLiveCandidatesDirect(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,attempted:false,blockers:['LIVE_KV_REQUIRED'],results:[]};
  const raw=await kv.get(STATUS_KEY);if(!raw)return{ok:true,attempted:false,skipped:'NO_RAPID_STATUS',results:[]};
  let report;try{report=JSON.parse(raw);}catch{return{ok:false,attempted:false,blockers:['RAPID_STATUS_INVALID'],results:[]};}
  const nowMs=Number(options.nowMs??Date.now()),candidates=(Array.isArray(report.candidates)?report.candidates:[]).filter(c=>text(c.phase).toUpperCase()==='LIVE'&&c.status==='DERIVED_CONFIDENCE_CANDIDATE'&&!analysisOnly(c)).sort((a,b)=>(num(b.fairProbabilityConservative)??0)-(num(a.fairProbabilityConservative)??0));
  const results=[];
  for(const candidate of candidates.slice(0,8)){
    const committee=committeeFor(candidate,nowMs);if(!committee.approved){results.push({eventId:candidate.eventId,attempted:false,blockers:committee.vetoes});continue;}
    const record=candidateRecord(candidate,nowMs),key=`betpro:shadow:picks:${record.recordId}`,existing=await kv.get(key);
    if(!existing)await kv.put(key,JSON.stringify(record));
    let stored=record;if(existing){try{stored=JSON.parse(existing);}catch{}}
    if(stored.state==='LIVE_AUTO_TELEGRAM_SENT'){results.push({eventId:candidate.eventId,recordId:stored.recordId,ok:true,attempted:false,duplicate:true});continue;}
    results.push({eventId:candidate.eventId,recordId:stored.recordId,...await publishLiveShadowRecord(env,key,stored,{...options,nowMs})});
  }
  return{ok:results.every(r=>r.ok!==false),attempted:results.some(r=>r.attempted===true),candidates:candidates.length,results};
}
export {candidateRecord,STATUS_KEY};
export default {publishRapidLiveCandidatesDirect};
