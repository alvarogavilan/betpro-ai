import runtime from './live-prematch-entrypoint-v62.js';
import {buildDerivedRapidSportsReport} from '../intelligence/rapid-sports-derived-market-evidence.js';
import {verifyRapidSportsCandidates} from '../operations/rapid-sports-exact-quote-gate.js';
import {handoffRapidSportsCandidates} from '../orchestration/rapid-sports-private-review.js';
import {sendRapidSportsDiagnostic} from '../operations/rapid-sports-telegram-diagnostic.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const SCAN_LOCK_PREFIX='operations:rapid-sports-derived-markets:scan-lock:v1:';
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function inferredLine(candidate={}){
  if(candidate.line!==null&&candidate.line!==undefined&&candidate.line!=='')return candidate.line;
  const s=String(candidate.selection||'');
  let m=s.match(/([+-]\d+(?:\.\d+)?)/);if(m)return Number(m[1]);
  m=s.match(/(?:over|under)\s*(\d+(?:\.\d+)?)/i);if(m)return Number(m[1]);
  return null;
}
function normalizeCandidateIdentity(candidate={}){const line=inferredLine(candidate);return line===candidate.line?candidate:{...candidate,line};}
function exactBlockerCounts(failed=[]){const out={};for(const row of failed||[])for(const blocker of row?.exactBet365?.blockers||[])out[blocker]=(out[blocker]||0)+1;return out;}
async function verifyByPhase(env,candidates=[],nowMs=Date.now()){
  const live=candidates.filter(r=>String(r?.phase).toUpperCase()==='LIVE'),prematch=candidates.filter(r=>String(r?.phase).toUpperCase()!=='LIVE');
  const [liveExact,prematchExact]=await Promise.all([
    live.length?verifyRapidSportsCandidates(env,live,{nowMs,maxAgeMs:60_000}):Promise.resolve({passed:[],failed:[]}),
    prematch.length?verifyRapidSportsCandidates(env,prematch,{nowMs,maxAgeMs:900_000}):Promise.resolve({passed:[],failed:[]})
  ]);
  const passed=[...liveExact.passed,...prematchExact.passed],failed=[...liveExact.failed,...prematchExact.failed];
  return{passed,failed,counts:{input:candidates.length,liveInput:live.length,prematchInput:prematch.length,passed:passed.length,failed:failed.length,livePassed:liveExact.passed.length,prematchPassed:prematchExact.passed.length},blockers:exactBlockerCounts(failed)};
}
function publicHandoff(result={}){const rows=Array.isArray(result?.results)?result.results:[];return{ok:result?.ok===true,attempted:result?.attempted===true,candidatesReceived:Number(result?.candidatesReceived||0),attempts:rows.filter(r=>r.attempted===true).length,successful:rows.filter(r=>r.ok===true).length,bySport:{esports:rows.filter(r=>String(r.sport).toLowerCase()==='esports').length,tableTennis:rows.filter(r=>String(r.sport).toLowerCase().replace('_','-')==='table-tennis').length},blockers:[...new Set(rows.flatMap(r=>Array.isArray(r.blockers)?r.blockers:[]))].slice(0,20),rows:rows.slice(0,10).map(r=>({eventId:r.eventId||null,sport:r.sport||null,phase:r.phase||null,marketName:r.marketName||null,selection:r.selection||null,line:r.line??null,odds:r.odds??null,probability:r.probability??null,attempted:r.attempted===true,ok:r.ok===true,skipped:r.skipped||null,stage:r.stage||null,blockers:Array.isArray(r.blockers)?r.blockers:[],error:r.error||null}))};}
async function persist(env,report){try{await store(env)?.put?.(STATUS_KEY,JSON.stringify(report),{expirationTtl:7*24*60*60});}catch{}return report;}
async function scan(env,nowMs=Date.now()){
  const rawReport=await buildDerivedRapidSportsReport(env,{nowMs});
  const candidates=(Array.isArray(rawReport.candidates)?rawReport.candidates:[]).map(normalizeCandidateIdentity);
  let exact={passed:[],failed:[],counts:{input:candidates.length,passed:0,failed:0},blockers:{}};
  try{exact=await verifyByPhase(env,candidates,nowMs);}catch(error){exact={passed:[],failed:[],counts:{input:candidates.length,passed:0,failed:candidates.length},blockers:{EXACT_GATE_EXCEPTION:1},error:String(error?.message||error)};}
  const report={...rawReport,generatedAt:new Date(nowMs).toISOString(),generatedAtMs:Number(nowMs),candidates,exactVerification:{counts:exact.counts,blockers:exact.blockers,error:exact.error||null,failed:exact.failed.slice(0,10).map(r=>({eventId:r.eventId,sport:r.sport,phase:r.phase,marketName:r.marketName,selection:r.selection,line:r.line,blockers:r?.exactBet365?.blockers||[]}))}};
  let handoff={ok:false,attempted:false,candidatesReceived:0,results:[]};
  try{handoff=await handoffRapidSportsCandidates(env,exact.passed,{nowMs,limit:3});}catch(error){handoff={ok:false,attempted:false,candidatesReceived:exact.passed.length,results:[{error:String(error?.message||error)}]};}
  return persist(env,{...report,reviewHandoff:publicHandoff(handoff)});
}
async function read(env){try{const raw=await store(env)?.get?.(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function shouldScanThisMinute(env,scheduledTime=Date.now()){
  const kv=store(env);if(!kv)return true;
  const minuteBucket=Math.floor(Number(scheduledTime||Date.now())/60000),key=`${SCAN_LOCK_PREFIX}${minuteBucket}`;
  try{if(await kv.get(key))return false;await kv.put(key,'1',{expirationTtl:120});return true;}catch{return true;}
}
async function scanOncePerMinute(env,scheduledTime){if(!(await shouldScanThisMinute(env,scheduledTime)))return null;return scan(env,Number(scheduledTime||Date.now()));}
async function scanThenDiagnostic(env,scheduledTime){const report=await scanOncePerMinute(env,scheduledTime);if(!report)return null;const diagnostic=await sendRapidSportsDiagnostic(env,{nowMs:Date.now()});return{report,diagnostic};}
export default{
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/health/rapid-sports-derived-markets'){const cached=await read(env);return json(cached||{ok:false,reason:'NO_DERIVED_MARKET_SCAN_YET'},cached?200:404);}
    return runtime.fetch(request,env,ctx);
  },
  async scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    ctx?.waitUntil?.(scanThenDiagnostic(env,controller?.scheduledTime||Date.now()).catch(()=>null));
    return base;
  }
};
export{STATUS_KEY,SCAN_LOCK_PREFIX,inferredLine,normalizeCandidateIdentity,exactBlockerCounts,verifyByPhase,publicHandoff,scan,read,shouldScanThisMinute,scanOncePerMinute,scanThenDiagnostic};
