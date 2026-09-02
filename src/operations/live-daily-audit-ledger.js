const PREFIX='betpro:live-audit:v1:';
const TTL_SECONDS=14*24*60*60;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function store(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function madridDate(nowMs=Date.now()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(nowMs));const values=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${values.year}-${values.month}-${values.day}`;}
function safeTimestamp(value,nowMs=Date.now()){const parsed=Date.parse(value);return Number.isFinite(parsed)?new Date(parsed).toISOString():new Date(nowMs).toISOString();}
function recordKey(record={},nowMs=Date.now()){const at=safeTimestamp(record.at,nowMs);return `${PREFIX}${madridDate(Date.parse(at))}:${at}:${text(record.type)||'unknown'}`;}

export function summarizeFastLiveAudit(status={}){
  const scan=status?.scan||{},universe=status?.universe||{};
  return{type:'fast',at:status?.completedAt||status?.startedAt||new Date().toISOString(),ok:status?.ok===true,skipped:status?.skipped===true,reason:status?.reason||null,fixtureIds:list(universe.fixtureIds).map(String),competitions:list(universe.competitions).map(text).filter(Boolean),fixturesReceived:Number(scan.liveFixturesReceived||0),eventsAnalyzed:Number(scan.eventsAnalyzed||0),actionableEvents:Number(scan.actionableEvents||0),picksReady:Number(scan.picksReady||0),bet365PayloadFixtures:Number(scan.bet365PayloadFixtures||0),bet365Matched:Number(scan.bet365Matched||0),blocker:scan.blocker||null,candidates:list(scan.candidateFilterDiagnostics).map(row=>({fixtureId:row?.fixtureId===null||row?.fixtureId===undefined?null:String(row.fixtureId),blocker:row?.blocker||null,totalBet365Quotes:Number(row?.totalBet365Quotes||0),verifiedExactMarkets:list(row?.candidateFilters).filter(item=>item?.verified===true).map(item=>item?.requested||null).filter(Boolean),frozenPredictions:list(row?.evaluatedMarkets).map(item=>({market:item?.market||null,selection:item?.selection||null,line:item?.line??null,period:item?.period||'live',odds:item?.odds??null,quoteTimestamp:item?.quoteTimestamp||null,modelProbability:item?.modelProbability??null,edge:item?.edge??null,expectedValue:item?.expectedValue??null,selectionEligible:item?.selectionEligible===true,rejectionReasons:list(item?.rejectionReasons)}))}))};
}
export function summarizeGovernedLiveAudit(body={}){
  const live=body?.pickLanes?.live||{},obs=body?.observability||{},funnel=obs?.funnel?.live||{},nearest=obs?.nearestBlocker?.live||{};
  return{type:'governed',at:live?.lastRealRunAt||body?.pickLanes?.at||obs?.observedAt||new Date().toISOString(),ok:body?.ok===true,fixtureIds:[],competitions:[],fixturesReceived:Number(live.fixturesReceived||funnel.fixturesReceived||0),eventsAnalyzed:Number(live.eventsAnalyzed||0),actionableEvents:Number(live.verifiedCandidates||0),picksReady:Number(live.picksReady||0),bet365PayloadFixtures:Number(live.bet365PayloadFixtures||0),bet365Matched:Number(live.bet365MatchedFixtures||0),blocker:nearest?.blockerCode||live?.nearestBlocker||list(live?.blockers)[0]||null,funnel,reviewRequested:Number(live.reviewsRequested||0),verifiedReceipts:Number(live.verifiedReceipts||0)};
}
export async function writeLiveAuditRecord(env={},record={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.put)return{ok:false,error:'LIVE_AUDIT_STORE_UNAVAILABLE'};
  const normalized={...record,at:safeTimestamp(record.at,nowMs),date:madridDate(Date.parse(safeTimestamp(record.at,nowMs)))};
  await kv.put(recordKey(normalized,nowMs),JSON.stringify(normalized),{expirationTtl:TTL_SECONDS});
  return{ok:true,record:normalized};
}
export async function readLiveAuditRecords(env={},date=madridDate()){
  const kv=store(env);if(!kv?.list||!kv?.get)return[];
  const prefix=`${PREFIX}${date}:`;let cursor=undefined,records=[];
  do{const page=await kv.list({prefix,cursor});for(const key of list(page?.keys)){try{const raw=await kv.get(key.name);if(raw)records.push(JSON.parse(raw));}catch{}}cursor=page?.list_complete===false?page?.cursor:undefined;}while(cursor);
  return records.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
export function aggregateLiveAudit(records=[],date=madridDate()){
  const fixtureIds=new Set(),competitions=new Set(),blockers={},totals={cycles:0,fastCycles:0,governedCycles:0,fixturesReceived:0,eventsAnalyzed:0,actionableEvents:0,picksReady:0,bet365Matched:0,reviewsRequested:0};
  for(const record of list(records)){totals.cycles+=1;if(record.type==='fast')totals.fastCycles+=1;if(record.type==='governed')totals.governedCycles+=1;totals.fixturesReceived+=Number(record.fixturesReceived||0);totals.eventsAnalyzed+=Number(record.eventsAnalyzed||0);totals.actionableEvents+=Number(record.actionableEvents||0);totals.picksReady+=Number(record.picksReady||0);totals.bet365Matched+=Number(record.bet365Matched||0);totals.reviewsRequested+=Number(record.reviewRequested||0);for(const id of list(record.fixtureIds))fixtureIds.add(String(id));for(const candidate of list(record.candidates)){if(candidate?.fixtureId!==null&&candidate?.fixtureId!==undefined)fixtureIds.add(String(candidate.fixtureId));}for(const value of list(record.competitions))competitions.add(text(value));const codes=new Set([record.blocker,...list(record.candidates).map(row=>row?.blocker)].filter(Boolean));for(const code of codes)blockers[code]=(blockers[code]||0)+1;}
  return{ok:true,model:'betpro-live-daily-audit-v1',date,timezone:'Europe/Madrid',firstObservedAt:records[0]?.at||null,lastObservedAt:records.at(-1)?.at||null,uniqueFixtures:[...fixtureIds],competitions:[...competitions],blockers,totals,records:list(records)};
}
export async function liveAuditResponse(env={},date=madridDate()){const records=await readLiveAuditRecords(env,date);return new Response(JSON.stringify(aggregateLiveAudit(records,date)),{status:200,headers:JSON_HEADERS});}
export{PREFIX,TTL_SECONDS,madridDate,recordKey};
export default{summarizeFastLiveAudit,summarizeGovernedLiveAudit,writeLiveAuditRecord,readLiveAuditRecords,aggregateLiveAudit,liveAuditResponse};
