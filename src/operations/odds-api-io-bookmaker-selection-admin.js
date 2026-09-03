import selectedConsensus from '../ingestion/odds-api-io-selected-consensus.js';

const { extractSelectedBookmakers, selectedConsensusNames } = selectedConsensus;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const TARGET_BOOKMAKER='Bet365';
const CONSENSUS_BOOKMAKERS=Object.freeze(['Bet365']);
const AUDIT_KEY='provider:odds-api-io:bookmaker-selection:last';
function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function hasName(names,name){return names.some(value=>text(value).toLowerCase()===text(name).toLowerCase());}
function selectionState(payload){
  const selected=extractSelectedBookmakers(payload);
  const usable=selectedConsensusNames(CONSENSUS_BOOKMAKERS,selected);
  const bet365Selected=hasName(selected,'Bet365');
  return{selected,usable,bet365Selected,targetSelected:bet365Selected,accountConsensusReady:bet365Selected,consensusReady:bet365Selected,pricingPolicy:'BET365_ONLY',peerDepthOptional:false};
}
function crossProviderReady(){return false;}
async function writeAudit(env,entry){const store=env.LIVE_KV||env.BETPRO_MEMORY;if(store?.put)await store.put(AUDIT_KEY,JSON.stringify(entry),{expirationTtl:60*60*24*30});}

export async function ensureThirdConsensusBookmaker(env={},fetchImpl=fetch,nowMs=Date.now()){
  void fetchImpl;
  const result={ok:false,error:'PEER_BOOKMAKER_SELECTION_DISABLED_BET365_ONLY',httpStatus:410,mutated:false,target:TARGET_BOOKMAKER,mode:'BET365_ONLY',at:new Date(nowMs).toISOString()};
  await writeAudit(env,result);
  return result;
}

export async function handleOddsApiIoBookmakerSelectionAdmin(request,env={}){
  const safety={humanReviewRequired:true,automaticApproval:false,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false};
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety},401);
  const result=await ensureThirdConsensusBookmaker(env);
  return json({...result,safety},410);
}

export { TARGET_BOOKMAKER, CONSENSUS_BOOKMAKERS, AUDIT_KEY, selectionState, crossProviderReady };
