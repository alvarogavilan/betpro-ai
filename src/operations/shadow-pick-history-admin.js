const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function clean(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=clean(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?clean(bearer.slice(7)):clean(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function safeLimit(value){const parsed=Number.parseInt(String(value||'25'),10);return Number.isFinite(parsed)?Math.max(1,Math.min(parsed,100)):25;}
function publicRecord(record={}){const publication=record.publication||{},settlement=record.settlement||{};return{recordId:record.recordId||null,state:record.state||null,createdAt:record.createdAt||null,observedAt:record.observedAt||null,fixtureId:record.fixtureId||null,homeTeam:publication.homeTeam||null,awayTeam:publication.awayTeam||null,competition:publication.competition||null,kickoff:publication.kickoff||null,live:publication.live===true,market:record.market||publication.market||null,selection:record.selection||publication.selection||null,line:publication.line??null,odds:record.odds??publication.odds??null,bookmaker:publication.bookmaker||null,bet365Verified:publication.bet365Verified===true,committeeApproved:publication.committeeApproved===true,humanReviewRequired:record.humanReviewRequired!==false,humanReviewApproved:record.humanReviewApproved===true,telegram:{sent:record.telegram?.sent===true,reviewRequested:record.telegram?.reviewRequested===true},outcome:record.outcome??settlement.outcome??null,officialResult:settlement.officialResult??null,resultExplanation:record.resultExplanation||settlement.explanation||null,settledAt:settlement.settledAt||null,closingOdds:record.closingOdds??settlement.closingOdds??null,clv:record.clv??settlement.clv??null,externalEffectsExecuted:record.externalEffectsExecuted===true};}
export async function handleShadowPickHistoryAdmin(request,env={}){
  if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return json({ok:false,error:'LIVE_KV_REQUIRED'},503);
  const url=new URL(request.url),limit=safeLimit(url.searchParams.get('limit')),state=clean(url.searchParams.get('state')).toUpperCase(),query=clean(url.searchParams.get('q')).toLowerCase();
  const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000});
  const keys=(listed?.keys||[]).map(item=>item.name).filter(name=>name!=='betpro:shadow:picks:latest');
  const records=[];
  for(const key of keys){try{const raw=await env.LIVE_KV.get(key);if(!raw)continue;const record=JSON.parse(raw);const item=publicRecord(record);const haystack=[item.recordId,item.homeTeam,item.awayTeam,item.competition,item.market,item.selection,item.state,item.resultExplanation].join(' ').toLowerCase();if(state&&clean(item.state).toUpperCase()!==state)continue;if(query&&!haystack.includes(query))continue;records.push(item);}catch{}}
  records.sort((a,b)=>Date.parse(b.createdAt||b.observedAt||0)-Date.parse(a.createdAt||a.observedAt||0));
  return json({ok:true,readOnly:true,total:records.length,limit,results:records.slice(0,limit),safety:{humanReviewRequired:true,automaticBetting:false,payments:false,tokenExposed:false}});
}
export default{handleShadowPickHistoryAdmin};