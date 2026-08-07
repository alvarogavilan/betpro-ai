import selectedConsensus from '../ingestion/odds-api-io-selected-consensus.js';

const { extractSelectedBookmakers, selectedConsensusNames } = selectedConsensus;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const BASE_URL='https://api.odds-api.io/v3';
const TARGET_BOOKMAKER='Unibet';
const CONSENSUS_BOOKMAKERS=Object.freeze(['Bet365','SingBet','Unibet','William Hill','Betway']);
const AUDIT_KEY='provider:odds-api-io:bookmaker-selection:last';
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJson(value){try{return await value.json();}catch{return null;}}
function endpoint(path,apiKey,params={}){const url=new URL(`${BASE_URL}${path}`);url.searchParams.set('apiKey',apiKey);for(const [key,value] of Object.entries(params))if(text(value))url.searchParams.set(key,text(value));return url.toString();}
async function providerCall(fetchImpl,url,options={}){const response=await fetchImpl(url,{headers:{accept:'application/json'},...options});return{ok:response?.ok===true,status:Number(response?.status||0),body:await readJson(response)};}
function hasName(names,name){return names.some(value=>text(value).toLowerCase()===text(name).toLowerCase());}
function selectionState(payload){
  const selected=extractSelectedBookmakers(payload),usable=selectedConsensusNames(CONSENSUS_BOOKMAKERS,selected),accountConsensusReady=hasName(usable,'Bet365')&&usable.length>=3;
  return{selected,usable,bet365Selected:hasName(selected,'Bet365'),targetSelected:hasName(selected,TARGET_BOOKMAKER),accountConsensusReady,consensusReady:accountConsensusReady};
}
function crossProviderReady(env={},state={}){return state.bet365Selected===true&&Array.isArray(state.usable)&&state.usable.length>=2&&text(env.BETPRO_API_FOOTBALL_KEY).length>0;}
async function writeAudit(env,entry){const store=env.LIVE_KV||env.BETPRO_MEMORY;if(store?.put)await store.put(AUDIT_KEY,JSON.stringify(entry),{expirationTtl:60*60*24*30});}

export async function ensureThirdConsensusBookmaker(env={},fetchImpl=fetch,nowMs=Date.now()){
  const apiKey=text(env.BETPRO_ODDS_API_IO_KEY),at=new Date(nowMs).toISOString();
  if(!apiKey)return{ok:false,error:'ODDS_API_IO_NOT_CONFIGURED',httpStatus:424,at};
  const beforeResponse=await providerCall(fetchImpl,endpoint('/bookmakers/selected',apiKey));
  if(!beforeResponse.ok)return{ok:false,error:'SELECTED_BOOKMAKERS_READ_FAILED',httpStatus:beforeResponse.status||424,providerStatus:beforeResponse.status,at};
  const before=selectionState(beforeResponse.body);
  if(!before.bet365Selected){
    const result={ok:false,error:'BET365_MUST_ALREADY_BE_SELECTED',httpStatus:409,before,at};
    await writeAudit(env,{...result,target:TARGET_BOOKMAKER,mutated:false});
    return result;
  }
  if(before.accountConsensusReady){
    const result={ok:true,idempotent:true,mutated:false,target:TARGET_BOOKMAKER,mode:'ACCOUNT_SELECTED_THREE_BOOKMAKER',before,after:before,providerStatuses:{readBefore:beforeResponse.status,select:null,readAfter:null},at};
    await writeAudit(env,result);
    return result;
  }
  const selectResponse=await providerCall(fetchImpl,endpoint('/bookmakers/selected/select',apiKey,{bookmakers:TARGET_BOOKMAKER}),{method:'PUT'});
  if(!selectResponse.ok){
    // 2026-08-07 (issue #837, CEO directive): the real rejection reason from odds-api.io itself
    // (e.g. "plan does not include this bookmaker") was already being fetched into
    // selectResponse.body but silently dropped -- the caller only ever saw a bare httpStatus.
    // Surface it verbatim so a real 403/4xx rejection is diagnosable without guessing.
    const result={ok:false,error:'BOOKMAKER_SELECTION_FAILED',httpStatus:selectResponse.status||424,providerResponseBody:selectResponse.body,target:TARGET_BOOKMAKER,mode:'ACCOUNT_SELECTION_REQUIRED',before,after:before,crossProviderFallbackAvailable:crossProviderReady(env,before),providerStatuses:{readBefore:beforeResponse.status,select:selectResponse.status,readAfter:null},mutated:false,at};
    await writeAudit(env,result);
    return result;
  }
  const afterResponse=await providerCall(fetchImpl,endpoint('/bookmakers/selected',apiKey));
  if(!afterResponse.ok){
    const result={ok:false,error:'BOOKMAKER_SELECTION_RECHECK_FAILED',httpStatus:afterResponse.status||424,target:TARGET_BOOKMAKER,mode:'ACCOUNT_SELECTION_REQUIRED',before,providerStatuses:{readBefore:beforeResponse.status,select:selectResponse.status,readAfter:afterResponse.status},mutated:true,at};
    await writeAudit(env,result);
    return result;
  }
  const after=selectionState(afterResponse.body),ok=after.targetSelected&&after.accountConsensusReady;
  const result={ok,error:ok?null:'THREE_BOOKMAKER_CONSENSUS_NOT_READY',httpStatus:ok?200:409,idempotent:false,mutated:true,target:TARGET_BOOKMAKER,mode:ok?'ACCOUNT_SELECTED_THREE_BOOKMAKER':'ACCOUNT_SELECTION_REQUIRED',before,after,providerStatuses:{readBefore:beforeResponse.status,select:selectResponse.status,readAfter:afterResponse.status},at};
  await writeAudit(env,result);
  return result;
}

export async function handleOddsApiIoBookmakerSelectionAdmin(request,env={}){
  const safety={humanReviewRequired:true,automaticApproval:false,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false};
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety},401);
  let body={};try{body=await request.json();}catch{}
  if(body?.confirmed!==true||text(body?.bookmaker||TARGET_BOOKMAKER).toLowerCase()!==TARGET_BOOKMAKER.toLowerCase())return json({ok:false,error:'EXPLICIT_UNIBET_SELECTION_CONFIRMATION_REQUIRED',safety},400);
  try{
    const result=await ensureThirdConsensusBookmaker(env);
    return json({...result,safety:{...safety,externalEffectsExecuted:result.mutated===true}},result.ok?200:result.httpStatus||424);
  }catch(error){
    return json({ok:false,error:'BOOKMAKER_SELECTION_RECOVERY_FAILED',detail:text(error?.message||error).slice(0,200),safety},424);
  }
}

export { TARGET_BOOKMAKER, CONSENSUS_BOOKMAKERS, AUDIT_KEY, selectionState, crossProviderReady };