import runtime from './live-prematch-entrypoint-v60.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:rapid-sports-prematch-cycle:status:v1';
const MIN_ODDS=1.40;
const MIN_EDGE=0.015;
const MIN_EV=0.02;
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJson(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function isMatchWinner(row={}){const s=`${text(row.marketName)} ${text(row.market)} ${text(row.family)}`;return /(^|\s)(ml|moneyline|match winner|winner|1x2|h2h|result)(\s|$)/i.test(s);}
function fairProbability(row={}){return num(row.fairProbabilityConservative??row.modelProbability??row.lower95??row?.evidence?.lower95);}
function minAcceptableOddFromProbability(p){
  const prob=num(p);if(prob===null||prob<=MIN_EDGE||prob>=1)return null;
  const byEv=(1+MIN_EV)/prob;
  const byEdge=1/(prob-MIN_EDGE);
  return Math.max(MIN_ODDS,byEv,byEdge);
}
function compactRangeCandidate(row={}){
  const p=fairProbability(row),floor=minAcceptableOddFromProbability(p),observedOdd=num(row.odds??row.bet365Odd),analysisOnly=isMatchWinner(row);
  const observedEdge=p!==null&&observedOdd!==null&&observedOdd>1?p-(1/observedOdd):null;
  const observedEv=p!==null&&observedOdd!==null?p*observedOdd-1:null;
  const evidenceReady=Boolean(row?.evidence?.evidenceReady??row?.evidenceReady??row?.gatePass??(p!==null));
  const rangeEligible=Boolean(!analysisOnly&&evidenceReady&&floor!==null&&(observedOdd===null||observedOdd+1e-12>=floor));
  return {
    status:analysisOnly?'ANALYSIS_ONLY_MATCH_WINNER':rangeEligible?'PRICE_RANGE_REVIEW_ELIGIBLE':'PRICE_RANGE_WATCH_ONLY',
    eventId:text(row.eventId),sport:text(row.sport),format:text(row.format),competition:text(row.competition),startsAt:row.startsAt||null,
    home:row.home||null,away:row.away||null,marketName:text(row.marketName||row.market),selection:text(row.selection),line:row.line??null,
    fairProbability:p,minAcceptableOdd:floor,observedReferenceOdd:observedOdd,observedAt:row.capturedAt||null,
    observedEdge,observedEv,
    exactBet365Verified:Boolean(row?.exactBet365?.ok===true),
    exactBet365RequiredForOfficialPick:false,
    humanPriceCheckRequired:true,
    instruction:floor===null?'NO_VALID_PRICE_FLOOR':`CEO review is valid only if the actual offered price is >= ${floor.toFixed(2)}; do not claim an exact Bet365 price unless verified.`,
    evidenceReady,
    reasons:Array.isArray(row.reasons)?row.reasons:[],
    sourceModel:text(row.sourceModel||row?.evidence?.sourceModel||row?.evidence?.scope)
  };
}
function dedupe(rows=[]){const seen=new Set(),out=[];for(const row of rows){if(!row?.eventId||!row?.marketName||!row?.selection)continue;const key=[row.eventId,row.marketName,row.selection,row.line??''].map(text).join('|');if(seen.has(key))continue;seen.add(key);out.push(row);}return out;}
async function priceRangeReport(env={}){
  const status=await readJson(env,STATUS_KEY);
  if(!status)return {ok:false,mode:'RAPID_SPORTS_PRICE_RANGE_REVIEW',reason:'NO_RAPID_SPORTS_STATUS'};
  const raw=[...(Array.isArray(status.candidates)?status.candidates:[]),status.bestCandidate,status.bestWatch,status.bestNear].filter(Boolean);
  const rows=dedupe(raw.map(compactRangeCandidate)).sort((a,b)=>Number(b.status==='PRICE_RANGE_REVIEW_ELIGIBLE')-Number(a.status==='PRICE_RANGE_REVIEW_ELIGIBLE')||(num(b.observedEv)??-99)-(num(a.observedEv)??-99));
  return {
    ok:true,mode:'RAPID_SPORTS_PRICE_RANGE_REVIEW',generatedAt:new Date().toISOString(),sourceAt:status.at||null,
    policy:{purpose:'Do not discard a model-backed opportunity only because exact Bet365 price verification is unavailable.',officialPickRequiresExactBet365:false,minimumOdds:MIN_ODDS,minimumEdge:MIN_EDGE,minimumEv:MIN_EV,matchWinnerDelivery:'ANALYSIS_ONLY',noFabricatedOdds:true,humanPriceCheckRequired:true},
    counts:{inputRows:raw.length,uniqueRows:rows.length,eligible:rows.filter(r=>r.status==='PRICE_RANGE_REVIEW_ELIGIBLE').length,analysisOnly:rows.filter(r=>r.status==='ANALYSIS_ONLY_MATCH_WINNER').length},
    eligible:rows.filter(r=>r.status==='PRICE_RANGE_REVIEW_ELIGIBLE').slice(0,20),
    watch:rows.filter(r=>r.status==='PRICE_RANGE_WATCH_ONLY').slice(0,20),
    analysisOnly:rows.filter(r=>r.status==='ANALYSIS_ONLY_MATCH_WINNER').slice(0,20)
  };
}
export default{
  fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-sports-price-range')return priceRangeReport(env).then(r=>json(r,r.ok?200:404)).catch(error=>json({ok:false,error:String(error?.message||error)},500));return runtime.fetch(request,env,ctx);},
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};
export{MIN_ODDS,MIN_EDGE,MIN_EV,isMatchWinner,fairProbability,minAcceptableOddFromProbability,compactRangeCandidate,priceRangeReport};
