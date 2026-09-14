const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function clean(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=clean(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?clean(bearer.slice(7)):clean(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function safeLimit(value){const parsed=Number.parseInt(String(value||'25'),10);return Number.isFinite(parsed)?Math.max(1,Math.min(parsed,100)):25;}
function publicRecord(record={}){const p=record.publication||{},s=record.settlement||{},committee=p.committee||{},evidence=p.evidence||{};return{recordId:record.recordId||null,state:record.state||null,createdAt:record.createdAt||null,observedAt:record.observedAt||null,fixtureId:record.fixtureId||null,homeTeam:p.homeTeam||null,awayTeam:p.awayTeam||null,competition:p.competition||null,kickoff:p.kickoff||null,minute:p.minute??null,score:p.score||null,live:p.live===true,market:record.market||p.market||null,selection:record.selection||p.selection||null,line:p.line??null,odds:record.odds??p.odds??null,bookmaker:p.bookmaker||null,bet365Verified:p.bet365Verified===true,committeeApproved:p.committeeApproved===true,committee:{verdict:committee.verdict||null,summary:committee.summary||null,votes:Array.isArray(committee.votes)?committee.votes:[],vetoes:Array.isArray(committee.vetoes)?committee.vetoes:[]},sportsThesis:p.sportsThesis||null,entryCondition:p.entryCondition||null,invalidationCondition:p.invalidationCondition||null,marketSelectionReason:p.marketSelectionReason||null,strengths:Array.isArray(p.strengths)?p.strengths:[],risks:Array.isArray(p.risks)?p.risks:[],probability:{model:p.modelProbability??null,implied:p.impliedProbability??null,edge:p.edge??null,expectedValue:p.expectedValue??null,fairOdds:p.fairOdds??null,minimumAcceptableOdd:p.minimumAcceptableOdd??null,confidence:p.confidence??null,risk:p.risk??null,riskLevel:p.riskLevel||null,dataQuality:p.dataQuality??null},evidence:{historical:evidence.historical||null,sporting:evidence.sporting||null,market:evidence.market||null,currentTeamNews:evidence.currentTeamNews||null},dataSources:Array.isArray(p.dataSources)?p.dataSources:[],humanReviewRequired:record.humanReviewRequired!==false,humanReviewApproved:record.humanReviewApproved===true,telegram:{sent:record.telegram?.sent===true,reviewRequested:record.telegram?.reviewRequested===true,notificationStatus:record.telegram?.notificationStatus||null,lastNotificationError:record.telegram?.lastNotificationError||null,lastNotificationErrorDetail:record.telegram?.lastNotificationErrorDetail||null},outcome:record.outcome??s.outcome??null,officialResult:s.officialResult??null,resultExplanation:record.resultExplanation||s.explanation||null,settledAt:s.settledAt||null,closingOdds:record.closingOdds??s.closingOdds??null,clv:record.clv??s.clv??null,externalEffectsExecuted:record.externalEffectsExecuted===true};}
function norm(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.]+/g,' ').trim();}
function identity(item={}){return[item.fixtureId||`${norm(item.homeTeam)}-vs-${norm(item.awayTeam)}`,norm(item.market),norm(item.selection),item.line??'',Number(item.odds||0).toFixed(3)].join('|');}
function richness(item={}){return[item.homeTeam,item.awayTeam,item.competition,item.market,item.selection,item.sportsThesis,item.marketSelectionReason,item.entryCondition,item.invalidationCondition,item.outcome,item.resultExplanation].filter(Boolean).length+(item.bet365Verified?3:0)+(item.committeeApproved?3:0)+(item.humanReviewApproved?2:0);}
export async function handleShadowPickHistoryAdmin(request,env={}){
 if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
 if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
 if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return json({ok:false,error:'LIVE_KV_REQUIRED'},503);
 const url=new URL(request.url),limit=safeLimit(url.searchParams.get('limit')),state=clean(url.searchParams.get('state')).toUpperCase(),query=clean(url.searchParams.get('q')).toLowerCase();
 const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000});
 const keys=(listed?.keys||[]).map(item=>item.name).filter(name=>name!=='betpro:shadow:picks:latest'),map=new Map(),incomplete=[];
 // 2026-09-14: this used to fetch every key one at a time in a serial await loop -- with a real
 // production backlog that can approach the 1000-key list cap, that many sequential KV round
 // trips routinely blew past Cloudflare's request wall-clock limit, so this endpoint (needed to
 // diagnose a specific real report -- "el pick de Santa Cruz sigue sin veredicto") reliably timed
 // out with a connection reset instead of ever answering. Batch the reads concurrently instead,
 // the same pattern already used by settlement-operational-status.js's records().
 for(let index=0;index<keys.length;index+=50){
  const batch=await Promise.all(keys.slice(index,index+50).map(async key=>{try{const raw=await env.LIVE_KV.get(key);return raw?{key,raw}:null;}catch{return null;}}));
  for(const entry of batch){
   if(!entry)continue;
   let item;try{item=publicRecord(JSON.parse(entry.raw));}catch{continue;}
   const haystack=[item.recordId,item.homeTeam,item.awayTeam,item.competition,item.market,item.selection,item.state,item.sportsThesis,item.resultExplanation].join(' ').toLowerCase();
   if(state&&clean(item.state).toUpperCase()!==state)continue;
   if(query&&!haystack.includes(query))continue;
   if(!item.homeTeam||!item.awayTeam||!item.market||!item.selection){incomplete.push(item);continue;}
   const id=identity(item),existing=map.get(id);
   if(!existing||richness(item)>richness(existing)||(richness(item)===richness(existing)&&Date.parse(item.createdAt||item.observedAt||0)>Date.parse(existing.createdAt||existing.observedAt||0)))map.set(id,item);
  }
 }
 const records=[...map.values()].sort((a,b)=>Date.parse(b.createdAt||b.observedAt||0)-Date.parse(a.createdAt||a.observedAt||0));
 return json({ok:true,readOnly:true,total:records.length,limit,results:records.slice(0,limit),duplicatesCollapsed:Math.max(0,keys.length-incomplete.length-records.length),incompleteHidden:incomplete.length,safety:{humanReviewRequired:true,automaticBetting:false,payments:false,tokenExposed:false}});
}
export default{handleShadowPickHistoryAdmin};