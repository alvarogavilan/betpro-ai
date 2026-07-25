import { publicPickStatus } from '../runtime/worker-router-base.js';

const FEED_RESULT_CACHE_KEY='feed:ingestion:last-preview:v1';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const BUILD='first-pick-audit-v85';
const STAGES=[
  ['FIXTURE','FIXTURE_IDENTITY'],
  ['BET365','BET365_EXACT_QUOTE'],
  ['LIVE_STATS','CURRENT_LIVE_STATISTICS'],
  ['HISTORICAL','HISTORICAL_EVIDENCE'],
  ['SPORTING','SPORTING_EVIDENCE'],
  ['MARKET','MARKET_EVIDENCE'],
  ['PROBABILITY','PROBABILITY_MODEL'],
  ['VALUE','VALUE_GATE'],
  ['COMMITTEE','COMMITTEE_APPROVAL'],
  ['SHADOW','SHADOW_LEDGER'],
  ['TELEGRAM','PRIVATE_TELEGRAM_RECEIPT']
];

function text(value){return String(value??'').trim();}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function list(value){return Array.isArray(value)?value:[];}
function number(value,fallback=0){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function unique(values=[]){return[...new Set(values.map(text).filter(Boolean))].slice(0,40);}
function bool(value){return value===true||String(value??'').toLowerCase()==='true';}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function adminToken(request){const bearer=text(request?.headers?.get?.('authorization'));if(bearer.toLowerCase().startsWith('bearer '))return text(bearer.slice(7));return text(request?.headers?.get?.('x-admin-token'));}
function authorized(request,env={}){return sameText(adminToken(request),env.BETPRO_ADMIN_TOKEN);}
async function readJson(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}

function candidateBlockers(candidate={}){
  const committee=object(candidate.committee||candidate.committeeDecision);
  const evidence=object(candidate.evidence||candidate.intelligenceEvidence);
  const market=object(candidate.market);
  return unique([
    ...list(candidate.blockers),
    ...list(candidate.reasons),
    ...list(candidate.validationErrors),
    ...list(candidate.rejectionReasons),
    ...list(committee.blockers),
    ...list(committee.vetoes),
    ...list(evidence.blockers),
    text(candidate.blocker),text(candidate.reason),text(candidate.error),text(candidate.statusReason),
    bool(candidate.bet365Verified)||bool(candidate?.odds?.bet365Verified)?'':'BET365_QUOTE_REQUIRED',
    candidate.live===true&&!bool(candidate.liveStatisticsVerified)&&!bool(candidate.currentStatisticsVerified)?'LIVE_STATS_MISSING':'',
    evidence.historical===false?'MISSING_HISTORICAL_EVIDENCE':'',
    evidence.sporting===false?'MISSING_SPORTING_EVIDENCE':'',
    evidence.market===false?'MISSING_MARKET_EVIDENCE':'',
    market.name||candidate.marketName?'':'MARKET_IDENTITY_MISSING'
  ]);
}

function blockerStage(blocker){
  const value=text(blocker).toUpperCase();
  if(/FIXTURE|EVENT_IDENTITY|ORIENTATION/.test(value))return'FIXTURE';
  if(/BET365|BOOKMAKER|QUOTE|EXACT_MARKET|MARKET_IDENTITY|ODDS/.test(value))return'BET365';
  if(/LIVE_STAT|STATISTIC|API_FOOTBALL/.test(value))return'LIVE_STATS';
  if(/HISTORICAL/.test(value))return'HISTORICAL';
  if(/SPORTING/.test(value))return'SPORTING';
  if(/MARKET_EVIDENCE|INTELLIGENCE_EVIDENCE|EVIDENCE_JOIN/.test(value))return'MARKET';
  if(/PROBABILITY|FAIR_PRICE|MODEL/.test(value))return'PROBABILITY';
  if(/VALUE|EDGE|EXPECTED_VALUE|\bEV\b/.test(value))return'VALUE';
  if(/COMMITTEE|VETO|APPROVAL/.test(value))return'COMMITTEE';
  if(/SHADOW|LEDGER/.test(value))return'SHADOW';
  if(/TELEGRAM|PRIVATE_REVIEW|RECEIPT|MESSAGE_ID|CHAT_ID/.test(value))return'TELEGRAM';
  return'UNKNOWN';
}

function candidateIdentity(candidate={},index=0){
  const market=object(candidate.market),event=object(candidate.event||candidate.fixture),teams=object(event.teams||candidate.teams);
  return{
    rank:index+1,
    id:text(candidate.id||candidate.pickId)||null,
    eventId:text(candidate.eventId||candidate.fixtureId||event.id)||null,
    fixture:text(candidate.fixtureName||event.name||[teams.home?.name||candidate.homeTeam,teams.away?.name||candidate.awayTeam].filter(Boolean).join(' vs '))||null,
    market:text(market.name||candidate.marketName)||null,
    selection:text(market.selection||candidate.selection)||null,
    line:market.line??candidate.line??null,
    period:text(market.period||candidate.period)||null,
    odds:number(candidate?.odds?.bet365||candidate?.odds?.reference||candidate.bet365Odds||candidate.odds,0)||null,
    value:number(candidate.value??candidate.expectedValue??candidate.ev,0),
    edge:number(candidate.edge??candidate.valueEdge,0),
    confidence:number(candidate.confidence??candidate.score,0),
    state:text(candidate.state||candidate.status)||null
  };
}

function auditCandidate(candidate={},index=0){
  const blockers=candidateBlockers(candidate),byStage=new Map(STAGES.map(([key])=>[key,[]]));
  const unknown=[];
  for(const blocker of blockers){const stage=blockerStage(blocker);if(byStage.has(stage))byStage.get(stage).push(blocker);else unknown.push(blocker);}
  const firstFailed=STAGES.find(([key])=>byStage.get(key).length)?.[0]||null;
  const passed=firstFailed?STAGES.findIndex(([key])=>key===firstFailed):STAGES.length;
  return{
    ...candidateIdentity(candidate,index),
    proximityScore:passed*100+number(candidate.confidence??candidate.score,0)+number(candidate.value??candidate.expectedValue??candidate.ev,0),
    firstFailedStage:firstFailed,
    firstBlocker:firstFailed?byStage.get(firstFailed)[0]:unknown[0]||null,
    blockers,
    stages:STAGES.map(([key,label],stageIndex)=>({key,label,status:firstFailed===null?'PASSED':stageIndex<passed?'PASSED':stageIndex===passed?'FAILED':'NOT_REACHED',blockers:unique(byStage.get(key))})),
    unknownBlockers:unique(unknown),
    readyForHumanReview:firstFailed===null&&/PENDING_HUMAN_REVIEW|SHADOW_PENDING_HUMAN_REVIEW|REVIEW_READY/.test(text(candidate.state||candidate.status).toUpperCase())
  };
}

function feedCandidates(feed={}){
  const pools=[feed.picks,feed.candidates,feed.opportunities,feed.accepted,feed.rejected,feed.blocked,feed?.result?.picks,feed?.result?.candidates];
  const seen=new Set(),items=[];
  for(const pool of pools)for(const item of list(pool)){if(!item||typeof item!=='object')continue;const key=text(item.id||item.pickId||[item.eventId,item.marketName,item.selection,item.line].join('|'))||JSON.stringify(item).slice(0,300);if(seen.has(key))continue;seen.add(key);items.push(item);}
  if(feed.bestPick&&typeof feed.bestPick==='object')items.unshift(feed.bestPick);
  return items;
}

function dominantBlocker(candidates=[]){
  const counts=new Map();
  for(const candidate of candidates){const key=candidate.firstFailedStage||'READY';counts.set(key,(counts.get(key)||0)+1);}
  const sorted=[...counts.entries()].sort((a,b)=>b[1]-a[1]||STAGES.findIndex(([key])=>key===a[0])-STAGES.findIndex(([key])=>key===b[0]));
  const [stage,count]=sorted[0]||['NO_CANDIDATES',0];
  return{stage,count,total:candidates.length,share:candidates.length?Math.round(count*1000/candidates.length)/10:0};
}

export function buildFirstPickAudit({feed={},status={}}={}){
  const audited=feedCandidates(feed).map(auditCandidate).sort((a,b)=>b.readyForHumanReview-a.readyForHumanReview||b.proximityScore-a.proximityScore);
  const lanes=object(status.pickLanes),prematch=object(lanes.prematch),live=object(lanes.live),privateReview=object(status.privateReview);
  const fallbackBlockers=unique([prematch.nearestBlocker,live.nearestBlocker,...list(prematch.blockers),...list(live.blockers),status.reason,status.error]);
  return{
    ok:true,build:BUILD,generatedAt:new Date().toISOString(),mode:'READ_ONLY_FIRST_PICK_AUDIT',
    summary:{candidatesAudited:audited.length,readyForHumanReview:audited.filter(item=>item.readyForHumanReview).length,dominantBlocker:dominantBlocker(audited),nearestCandidate:audited[0]||null},
    candidates:audited.slice(0,50),
    pipelineFallback:{prematch:{nearestBlocker:text(prematch.nearestBlocker)||null,blockers:unique(list(prematch.blockers)),events:number(prematch.eventsReceived),picksReady:number(prematch.picksReadyForReview)},live:{nearestBlocker:text(live.nearestBlocker)||null,blockers:unique(list(live.blockers)),fixtures:number(live.fixturesReceived),analyzed:number(live.eventsAnalyzed),bet365CatalogEvents:number(live.bet365CatalogEvents),bet365MatchedFixtures:number(live.bet365MatchedFixtures),statisticsRecovered:number(live.statisticsRecovered),verifiedMarkets:number(live.verifiedMarkets),picksReady:number(live.picksReadyForReview)},fallbackBlockers},
    privateReview:{attempted:privateReview.attempted===true,reviewRequested:privateReview.reviewRequested===true,messageReceiptPresent:privateReview.messageReceiptPresent===true,chatReceiptPresent:privateReview.chatReceiptPresent===true,blockers:unique(list(privateReview.blockers)),error:text(privateReview.error)||null},
    safety:{readOnly:true,providerCalls:0,thresholdsChanged:false,committeeRulesChanged:false,bet365RequirementChanged:false,automaticBetting:false,payments:false,secretsExposed:false}
  };
}

export async function handleFirstPickAuditAdmin(request,env={}){
  if(request.method!=='GET')return new Response(JSON.stringify({ok:false,error:'METHOD_NOT_ALLOWED'}),{status:405,headers:JSON_HEADERS});
  if(!authorized(request,env))return new Response(JSON.stringify({ok:false,error:'UNAUTHORIZED'}),{status:401,headers:JSON_HEADERS});
  const [feed,status]=await Promise.all([readJson(env.LIVE_KV,FEED_RESULT_CACHE_KEY),publicPickStatus(env)]);
  return new Response(JSON.stringify(buildFirstPickAudit({feed:feed||{},status:status||{}}),null,2),{headers:JSON_HEADERS});
}

export{BUILD,FEED_RESULT_CACHE_KEY,STAGES,auditCandidate,blockerStage,candidateBlockers,dominantBlocker,feedCandidates};
export default{handleFirstPickAuditAdmin,buildFirstPickAudit};