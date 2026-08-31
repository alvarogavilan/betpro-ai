const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const MIN_LEGS=2;
const MAX_LEGS=2;
const MIN_PICK_ODDS=1.40;

function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
function roundOdds(value){return Math.round(Number(value)*10000)/10000;}
function fixtureIdentity(record){const pub=record?.publication||{};return text(pub.fixtureId||pub.eventId||record.fixtureId||record.eventId||`${pub.homeTeam||''}|${pub.awayTeam||''}|${pub.commenceTime||record.commenceTime||''}`).toLowerCase();}
function legFrom(record){const pub=record?.publication||{};return {recordId:text(record?.recordId),fixtureId:fixtureIdentity(record),homeTeam:text(pub.homeTeam),awayTeam:text(pub.awayTeam),market:text(pub.market),selection:text(pub.selection),odds:Number(pub.odds??record?.odds),live:pub.live===true,bet365Verified:pub.bet365Verified===true,committeeApproved:pub.committeeApproved===true,sportsThesis:text(pub.sportsThesis||record?.sportsThesis),sourceState:text(record?.state)};}
function blockersForLeg(leg){const blockers=[];if(!leg.recordId)blockers.push('RECORD_ID_REQUIRED');if(!leg.fixtureId)blockers.push('FIXTURE_IDENTITY_REQUIRED');if(!leg.homeTeam||!leg.awayTeam)blockers.push('TEAMS_REQUIRED');if(!leg.market||!leg.selection)blockers.push('MARKET_SELECTION_REQUIRED');if(!(leg.odds>=MIN_PICK_ODDS))blockers.push('MINIMUM_ODDS_1_40_REQUIRED');if(leg.live===true)blockers.push('LIVE_COMBINATION_NOT_ALLOWED');if(!leg.bet365Verified)blockers.push('BET365_VERIFICATION_REQUIRED');if(!leg.committeeApproved)blockers.push('COMMITTEE_APPROVAL_REQUIRED');if(!leg.sportsThesis)blockers.push('SPORTING_THESIS_REQUIRED');if(!['SHADOW_PENDING_HUMAN_REVIEW','SHADOW_APPROVED'].includes(leg.sourceState))blockers.push('ELIGIBLE_SHADOW_STATE_REQUIRED');return blockers;}
function combinationId(legs){const seed=legs.map(leg=>leg.recordId).sort().join('|');let hash=2166136261;for(let i=0;i<seed.length;i+=1){hash^=seed.charCodeAt(i);hash=Math.imul(hash,16777619);}return `combo-${(hash>>>0).toString(16).padStart(8,'0')}`;}

export async function handleCombinationPickAdmin(request,env={}){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const body=await readJson(request)||{};
  const recordIds=Array.isArray(body.recordIds)?[...new Set(body.recordIds.map(text).filter(Boolean))]:[];
  if(recordIds.length<MIN_LEGS||recordIds.length>MAX_LEGS)return json({ok:false,error:'COMBINATION_LEG_COUNT_INVALID',minimum:MIN_LEGS,maximum:MAX_LEGS,received:recordIds.length},400);

  const records=[];
  for(const recordId of recordIds){const raw=await env.LIVE_KV.get(`betpro:shadow:picks:${recordId}`);if(!raw)return json({ok:false,error:'SHADOW_RECORD_NOT_FOUND',recordId},404);try{records.push(JSON.parse(raw));}catch{return json({ok:false,error:'SHADOW_RECORD_INVALID',recordId},500);}}
  const legs=records.map(legFrom);
  const legBlockers=legs.map((leg,index)=>({index,recordId:leg.recordId,blockers:blockersForLeg(leg)})).filter(item=>item.blockers.length);
  if(legBlockers.length)return json({ok:false,error:'COMBINATION_LEG_NOT_ELIGIBLE',legs:legBlockers},409);

  const fixtureIds=legs.map(leg=>leg.fixtureId);
  const duplicateFixtures=[...new Set(fixtureIds.filter((value,index)=>fixtureIds.indexOf(value)!==index))];
  if(duplicateFixtures.length)return json({ok:false,error:'CORRELATED_FIXTURE_LEGS_NOT_ALLOWED',fixtureIds:duplicateFixtures},409);

  const id=combinationId(legs),key=`betpro:shadow:combinations:${id}`;
  const existingRaw=await env.LIVE_KV.get(key);
  if(existingRaw){try{return json({ok:true,idempotent:true,combination:JSON.parse(existingRaw),safety:{humanReviewRequired:true,automaticPublishing:false,automaticBetting:false,payments:false,correlatedSameFixtureLegs:false,maxLegs:2,prematchOnly:true,minimumLegOdds:MIN_PICK_ODDS}},200);}catch{return json({ok:false,error:'COMBINATION_RECORD_INVALID'},500);}}

  const createdAt=new Date().toISOString();
  const combinedOddsEstimate=roundOdds(legs.reduce((product,leg)=>product*leg.odds,1));
  const combination={combinationId:id,type:'COMBINATION',mode:'PREMATCH_ONLY',state:'COMBINATION_PENDING_HUMAN_REVIEW',createdAt,legs,legCount:legs.length,combinedOdds:combinedOddsEstimate,combinedOddsEstimate,combinedOddsSource:'PRODUCT_OF_INDIVIDUALLY_VERIFIED_LEG_ODDS',combinedBet365QuoteVerified:false,legsBet365Verified:true,committeeApproved:true,humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,publication:{enabled:false,automatic:false},betting:{enabled:false,automatic:false},payments:{enabled:false},policy:{prematchOnly:true,liveLegsAllowed:false,minimumLegOdds:MIN_PICK_ODDS},auditTrail:[{event:'COMBINATION_CREATED',at:createdAt,source:'protected_combination_admin',recordIds:legs.map(leg=>leg.recordId),combinedOddsSource:'PRODUCT_OF_INDIVIDUALLY_VERIFIED_LEG_ODDS',policy:'PREMATCH_ONLY_MIN_ODDS_1_40'}]};
  await env.LIVE_KV.put(key,JSON.stringify(combination));
  await env.LIVE_KV.put('betpro:shadow:combinations:latest',JSON.stringify({key,combinationId:combination.combinationId,createdAt,state:combination.state}));
  return json({ok:true,combination,safety:{humanReviewRequired:true,automaticPublishing:false,automaticBetting:false,payments:false,correlatedSameFixtureLegs:false,maxLegs:2,prematchOnly:true,minimumLegOdds:MIN_PICK_ODDS}},201);
}

export {MIN_LEGS,MAX_LEGS,MIN_PICK_ODDS,combinationId};
export default {handleCombinationPickAdmin};
