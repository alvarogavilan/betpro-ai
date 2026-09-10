import runtime from './live-prematch-entrypoint-v61.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:rapid-sports-prematch-cycle:status:v1';
const MIN_ODDS=1.40;
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJson(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function isMatchWinner(row={}){const s=`${text(row.marketName)} ${text(row.market)} ${text(row.family)}`;return /(^|\s)(ml|moneyline|match winner|winner|1x2|h2h|result)(\s|$)/i.test(s);}
function fairProbability(row={}){return num(row.fairProbabilityConservative??row.modelProbability??row.lower95??row?.evidence?.lower95);}
function sampleStrength(row={}){return num(row?.evidence?.samples??row?.evidence?.validation?.samples??row?.evidence?.holdout?.samples??row?.samples)??0;}
function confidenceTier(p){const x=num(p);if(x===null)return'UNRATED';if(x>=0.75)return'ELITE';if(x>=0.68)return'HIGH';if(x>=0.62)return'STRONG';if(x>=0.57)return'MODERATE';return'LOW';}
function minAcceptableOddFromProbability(p){const prob=num(p);if(prob===null||prob<=0||prob>=1)return null;return Math.max(MIN_ODDS,(1/prob)+0.000001);}
function compactConfidenceCandidate(row={}){
  const p=fairProbability(row),floor=minAcceptableOddFromProbability(p),observedOdd=num(row.odds??row.bet365Odd),analysisOnly=isMatchWinner(row),samples=sampleStrength(row);
  const observedEdge=p!==null&&observedOdd!==null&&observedOdd>1?p-(1/observedOdd):null;
  const observedEv=p!==null&&observedOdd!==null?p*observedOdd-1:null;
  const evidenceReady=Boolean(row?.evidence?.evidenceReady??row?.evidenceReady??row?.gatePass??false);
  const statisticallyBacked=Boolean(evidenceReady&&p!==null&&p>0.5);
  const priceAcceptable=Boolean(floor!==null&&observedOdd!==null&&observedOdd+1e-12>=floor);
  const reviewEligible=Boolean(!analysisOnly&&statisticallyBacked&&priceAcceptable);
  return {
    status:analysisOnly?'ANALYSIS_ONLY_MATCH_WINNER':reviewEligible?'CONFIDENCE_FIRST_REVIEW_ELIGIBLE':'CONFIDENCE_FIRST_WATCH_ONLY',
    eventId:text(row.eventId),sport:text(row.sport),format:text(row.format),competition:text(row.competition),startsAt:row.startsAt||null,
    home:row.home||null,away:row.away||null,marketName:text(row.marketName||row.market),selection:text(row.selection),line:row.line??null,
    fairProbability:p,confidenceTier:confidenceTier(p),evidenceSamples:samples,minAcceptableOdd:floor,observedReferenceOdd:observedOdd,observedAt:row.capturedAt||null,
    observedEdge,observedEv,positiveEv:observedEv!==null&&observedEv>0,
    exactBet365Verified:Boolean(row?.exactBet365?.ok===true),humanPriceCheckRequired:!Boolean(row?.exactBet365?.ok===true),
    evidenceReady,statisticallyBacked,priceAcceptable,
    decisionRule:floor===null?'NO_VALID_PROBABILITY':`Prioritize statistical confidence; offered price must be >= ${floor.toFixed(2)} so the bet is not negative-EV. Exact Bet365 cents are not required for discovery/review.`,
    reasons:Array.isArray(row.reasons)?row.reasons:[],sourceModel:text(row.sourceModel||row?.evidence?.sourceModel||row?.evidence?.scope)
  };
}
function dedupe(rows=[]){const seen=new Set(),out=[];for(const row of rows){if(!row?.eventId||!row?.marketName||!row?.selection)continue;const key=[row.eventId,row.marketName,row.selection,row.line??''].map(text).join('|');if(seen.has(key))continue;seen.add(key);out.push(row);}return out;}
function rank(a,b){return Number(b.status==='CONFIDENCE_FIRST_REVIEW_ELIGIBLE')-Number(a.status==='CONFIDENCE_FIRST_REVIEW_ELIGIBLE')||(num(b.fairProbability)??-1)-(num(a.fairProbability)??-1)||(num(b.evidenceSamples)??0)-(num(a.evidenceSamples)??0)||(num(b.observedEv)??-99)-(num(a.observedEv)??-99);}
async function confidenceFirstReport(env={}){
  const status=await readJson(env,STATUS_KEY);if(!status)return{ok:false,mode:'RAPID_SPORTS_CONFIDENCE_FIRST',reason:'NO_RAPID_SPORTS_STATUS'};
  const raw=[...(Array.isArray(status.candidates)?status.candidates:[]),status.bestCandidate,status.bestWatch,status.bestNear].filter(Boolean);
  const rows=dedupe(raw.map(compactConfidenceCandidate)).sort(rank);
  return{ok:true,mode:'RAPID_SPORTS_CONFIDENCE_FIRST',generatedAt:new Date().toISOString(),sourceAt:status.at||null,
    policy:{priorityOrder:['STATISTICAL_EVIDENCE','CONSERVATIVE_HIT_PROBABILITY','MODEL_ROBUSTNESS','PRICE_NOT_NEGATIVE_EV','MARKET_VALUE'],minimumOdds:MIN_ODDS,matchWinnerDelivery:'ANALYSIS_ONLY',exactBet365RequiredForDiscovery:false,exactBet365RequiredForReview:false,noFabricatedOdds:true,humanPriceCheckWhenUnverified:true},
    counts:{inputRows:raw.length,uniqueRows:rows.length,eligible:rows.filter(r=>r.status==='CONFIDENCE_FIRST_REVIEW_ELIGIBLE').length,highOrElite:rows.filter(r=>['HIGH','ELITE'].includes(r.confidenceTier)).length,analysisOnly:rows.filter(r=>r.status==='ANALYSIS_ONLY_MATCH_WINNER').length},
    eligible:rows.filter(r=>r.status==='CONFIDENCE_FIRST_REVIEW_ELIGIBLE').slice(0,20),watch:rows.filter(r=>r.status==='CONFIDENCE_FIRST_WATCH_ONLY').slice(0,20),analysisOnly:rows.filter(r=>r.status==='ANALYSIS_ONLY_MATCH_WINNER').slice(0,20)};
}
export default{fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/health/rapid-sports-confidence-first')return confidenceFirstReport(env).then(r=>json(r,r.ok?200:404)).catch(error=>json({ok:false,error:String(error?.message||error)},500));return runtime.fetch(request,env,ctx);},scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}};
export{MIN_ODDS,isMatchWinner,fairProbability,sampleStrength,confidenceTier,minAcceptableOddFromProbability,compactConfidenceCandidate,rank,confidenceFirstReport};
