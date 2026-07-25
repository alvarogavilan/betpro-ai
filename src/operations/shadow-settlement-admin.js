const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function text(value){return String(value??'').trim();}
function number(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
function parseJson(raw){if(!raw)return null;try{return JSON.parse(raw);}catch{return null;}}
function safeId(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');}

const SETTLEABLE_STATES=new Set(['SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT','LIVE_AUTO_TELEGRAM_SENT']);

export function buildSettlement(record={},input={}){
  const blockers=[];
  const outcome=text(input.outcome).toUpperCase();
  const closingOdds=number(input.closingOdds);
  const capturedOdds=number(record.odds??record.publication?.odds);
  const settledAt=text(input.settledAt||new Date().toISOString());
  const explanation=text(input.explanation||input.resultExplanation);
  if(!SETTLEABLE_STATES.has(text(record.state)))blockers.push('APPROVED_PICK_REQUIRED');
  if(record?.settlement?.settled===true||text(record.state)==='SETTLED')blockers.push('PICK_ALREADY_SETTLED');
  if(!['WON','LOST','VOID'].includes(outcome))blockers.push('VALID_OUTCOME_REQUIRED');
  if(closingOdds===null||closingOdds<=1)blockers.push('VALID_CLOSING_ODDS_REQUIRED');
  if(capturedOdds===null||capturedOdds<=1)blockers.push('VALID_CAPTURED_ODDS_REQUIRED');
  if(!settledAt||Number.isNaN(Date.parse(settledAt)))blockers.push('VALID_SETTLED_AT_REQUIRED');
  if(explanation.length<24)blockers.push('RESULT_EXPLANATION_REQUIRED');
  const normalizedAt=blockers.includes('VALID_SETTLED_AT_REQUIRED')?null:new Date(settledAt).toISOString();
  const clv=blockers.length?null:Number(((capturedOdds/closingOdds)-1).toFixed(6));
  return {ok:blockers.length===0,blockers,settlement:blockers.length?null:{settled:true,outcome,closingOdds,capturedOdds,clv,settledAt:normalizedAt,source:text(input.source)||'manual_admin',explanation}};
}

export async function handleShadowSettlementAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',externalEffectsExecuted:false},401);
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',externalEffectsExecuted:false},405);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED',externalEffectsExecuted:false},424);
  const body=await readJson(request);
  if(!body)return json({ok:false,error:'VALID_JSON_BODY_REQUIRED',externalEffectsExecuted:false},400);
  const recordId=safeId(body.recordId);
  if(!recordId)return json({ok:false,error:'RECORD_ID_REQUIRED',externalEffectsExecuted:false},400);
  const key=`betpro:shadow:picks:${recordId}`;
  const record=parseJson(await env.LIVE_KV.get(key));
  if(!record)return json({ok:false,error:'SHADOW_RECORD_NOT_FOUND',recordId,externalEffectsExecuted:false},404);
  const built=buildSettlement(record,body);
  if(!built.ok)return json({ok:false,error:'PICK_NOT_SETTLEABLE',blockers:built.blockers,recordId,externalEffectsExecuted:false},409);
  const auditTrail=[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'PICK_SETTLED',at:built.settlement.settledAt,outcome:built.settlement.outcome,closingOdds:built.settlement.closingOdds,capturedOdds:built.settlement.capturedOdds,clv:built.settlement.clv,explanation:built.settlement.explanation,source:built.settlement.source,externalEffectsExecuted:false}];
  const updated={...record,state:'SETTLED',closingOdds:built.settlement.closingOdds,outcome:built.settlement.outcome,clv:built.settlement.clv,resultExplanation:built.settlement.explanation,settlement:built.settlement,auditTrail,externalEffectsExecuted:record.externalEffectsExecuted===true};
  await env.LIVE_KV.put(key,JSON.stringify(updated));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state,settledAt:built.settlement.settledAt,outcome:built.settlement.outcome,clv:built.settlement.clv}));
  return json({ok:true,recordId,state:updated.state,settlement:built.settlement,record:updated,safety:{publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false}});
}

export default {buildSettlement,handleShadowSettlementAdmin};