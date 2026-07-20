import selectionModule from '../ingestion/odds-api-io-selected-consensus.js';

const { extractSelectedBookmakers,BASE_URL }=selectionModule;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const AUDIT_KEY='provider:odds-api-io:selected-bookmakers:last-action';
const COOLDOWN_KEY='provider:odds-api-io:verify-cooldown:v1';
const ALLOWED_TARGETS=new Set(['unibet','betway','william hill','singbet']);

function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
async function responseJson(response){try{return await response.json();}catch{return null;}}
function providerUrl(path,apiKey,bookmaker=''){const url=new URL(`${BASE_URL}${path}`);url.searchParams.set('apiKey',apiKey);if(bookmaker)url.searchParams.set('bookmakers',bookmaker);return url.toString();}
function canonical(value){return text(value).toLowerCase();}
function includesBookmaker(names,name){const expected=canonical(name);return names.some(value=>canonical(value)===expected);}
function safety(externalEffectsExecuted=false){return{providerConfiguration:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted};}
function redactDetail(value){return text(value).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,240);}
async function callProvider(fetchImpl,method,path,apiKey,bookmaker=''){
  const response=await fetchImpl(providerUrl(path,apiKey,bookmaker),{method,headers:{accept:'application/json'}});
  return{ok:response?.ok===true,status:Number(response?.status||0),body:await responseJson(response)};
}
async function selected(fetchImpl,apiKey){
  const result=await callProvider(fetchImpl,'GET','/bookmakers/selected',apiKey);
  return{...result,names:result.ok?extractSelectedBookmakers(result.body):[]};
}
async function activeCooldown(env={},nowMs=Date.now()){
  if(!env?.LIVE_KV?.get)return null;
  try{
    const raw=await env.LIVE_KV.get(COOLDOWN_KEY),parsed=raw?JSON.parse(raw):null,untilMs=Date.parse(parsed?.until||'');
    if(!Number.isFinite(untilMs)||untilMs<=nowMs)return null;
    return{until:new Date(untilMs).toISOString(),remainingMs:untilMs-nowMs,reason:text(parsed?.reason)||'ODDS_API_IO_RATE_LIMITED'};
  }catch{return null;}
}
async function audit(env={},entry={}){
  if(!env?.LIVE_KV?.put)return false;
  try{await env.LIVE_KV.put(AUDIT_KEY,JSON.stringify(entry),{expirationTtl:60*60*24*90});return true;}catch{return false;}
}

export async function handleOddsApiIoBookmakerSelectionAdmin(request,env={},options={}){
  const baseSafety=safety(false);
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety:baseSafety},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety:baseSafety},401);
  const apiKey=text(env.BETPRO_ODDS_API_IO_KEY);
  if(!apiKey)return json({ok:false,error:'ODDS_API_IO_NOT_CONFIGURED',safety:baseSafety},424);
  const body=await readJson(request)||{},action=text(body.action||'ensure_minimum').toLowerCase(),target=text(body.bookmaker||'Unibet'),targetKey=canonical(target);
  if(!['ensure_minimum','remove'].includes(action))return json({ok:false,error:'BOOKMAKER_SELECTION_ACTION_REQUIRED',safety:baseSafety},400);
  if(!ALLOWED_TARGETS.has(targetKey))return json({ok:false,error:'BOOKMAKER_NOT_ALLOWLISTED',allowed:[...ALLOWED_TARGETS],safety:baseSafety},400);
  if(body.confirmProviderSelection!==true)return json({ok:false,error:'EXPLICIT_PROVIDER_SELECTION_CONFIRMATION_REQUIRED',safety:baseSafety},409);
  const cooldown=await activeCooldown(env,options.nowMs??Date.now());
  if(cooldown)return json({ok:false,error:'ODDS_API_IO_RATE_LIMIT_COOLDOWN',cooldown,safety:baseSafety},429);
  const fetchImpl=options.fetchImpl||fetch,startedAt=new Date(options.nowMs??Date.now()).toISOString();
  let before;
  try{before=await selected(fetchImpl,apiKey);}catch(error){return json({ok:false,error:'SELECTED_BOOKMAKERS_READ_FAILED',detail:redactDetail(error?.message||error),safety:baseSafety},424);}
  if(!before.ok)return json({ok:false,error:before.status===429?'ODDS_API_IO_RATE_LIMITED':'SELECTED_BOOKMAKERS_READ_FAILED',providerStatus:before.status,safety:baseSafety},before.status===429?429:424);
  if(!includesBookmaker(before.names,'Bet365'))return json({ok:false,error:'BET365_SELECTION_MUST_BE_PRESERVED',before:before.names,safety:baseSafety},409);
  if(action==='ensure_minimum'&&before.names.length>=3){
    return json({ok:true,idempotent:true,mutated:false,action,target,before:before.names,after:before.names,minimumSatisfied:true,safety:baseSafety});
  }
  if(action==='ensure_minimum'&&includesBookmaker(before.names,target)){
    return json({ok:false,error:'THIRD_SELECTED_BOOKMAKER_STILL_REQUIRED',mutated:false,action,target,before:before.names,after:before.names,minimumSatisfied:false,safety:baseSafety},409);
  }
  if(action==='remove'&&!includesBookmaker(before.names,target)){
    return json({ok:true,idempotent:true,mutated:false,action,target,before:before.names,after:before.names,safety:baseSafety});
  }
  const method=action==='ensure_minimum'?'PUT':'DELETE';
  let mutation;
  try{mutation=await callProvider(fetchImpl,method,'/bookmakers/selected',apiKey,target);}catch(error){
    const entry={action,target,before:before.names,after:null,ok:false,error:'BOOKMAKER_SELECTION_REQUEST_FAILED',detail:redactDetail(error?.message||error),startedAt,completedAt:new Date(options.nowMs??Date.now()).toISOString()};
    await audit(env,entry);
    return json({...entry,safety:baseSafety},424);
  }
  if(!mutation.ok){
    const error=mutation.status===429?'ODDS_API_IO_RATE_LIMITED':mutation.status===401||mutation.status===403?'BOOKMAKER_SELECTION_PLAN_OR_AUTH_DENIED':'BOOKMAKER_SELECTION_REQUEST_FAILED';
    const entry={action,target,before:before.names,after:null,ok:false,error,providerStatus:mutation.status,startedAt,completedAt:new Date(options.nowMs??Date.now()).toISOString()};
    await audit(env,entry);
    return json({...entry,safety:baseSafety},mutation.status===429?429:mutation.status===401||mutation.status===403?403:424);
  }
  let after;
  try{after=await selected(fetchImpl,apiKey);}catch(error){
    const entry={action,target,before:before.names,after:null,ok:false,error:'BOOKMAKER_SELECTION_VERIFICATION_FAILED',detail:redactDetail(error?.message||error),startedAt,completedAt:new Date(options.nowMs??Date.now()).toISOString()};
    await audit(env,entry);
    return json({...entry,safety:safety(true)},424);
  }
  const targetExpected=action==='ensure_minimum',targetPresent=includesBookmaker(after.names,target),bet365Present=includesBookmaker(after.names,'Bet365'),minimumSatisfied=after.names.length>=3;
  const verified=after.ok&&bet365Present&&(targetExpected?targetPresent:!targetPresent)&&(action==='remove'||minimumSatisfied);
  const entry={action,target,before:before.names,after:after.names,ok:verified,mutated:true,providerStatus:after.status,bet365Preserved:bet365Present,minimumSatisfied,startedAt,completedAt:new Date(options.nowMs??Date.now()).toISOString()};
  const auditPersisted=await audit(env,entry);
  if(!verified)return json({...entry,error:'BOOKMAKER_SELECTION_VERIFICATION_FAILED',auditPersisted,safety:safety(true)},424);
  return json({...entry,auditPersisted,safety:safety(true)});
}

export{ALLOWED_TARGETS,AUDIT_KEY,COOLDOWN_KEY,activeCooldown};
export default{handleOddsApiIoBookmakerSelectionAdmin};