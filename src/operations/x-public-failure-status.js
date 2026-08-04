const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const ERROR_KEY='betpro:marketing:x:errors:v1';
const text=value=>String(value??'').trim();
const numberOrNull=value=>Number.isFinite(Number(value))?Number(value):null;
function safeDetail(value){return text(value).replace(/[\r\n\t]+/g,' ').slice(0,240)||null;}
function safeError(record={}){const result=record?.result||record?.lastError||{},details=result?.details||{};return{occurredAt:text(record?.occurredAt)||null,attempt:numberOrNull(record?.attempt),httpStatus:numberOrNull(result?.httpStatus),blockers:Array.isArray(result?.blockers)?result.blockers.map(text).filter(Boolean).slice(0,8):[],title:safeDetail(details?.title),detail:safeDetail(details?.detail),type:safeDetail(details?.type)};}
async function readErrors(env={}){const store=env.MARKETING_KV||env.LIVE_KV;if(!store?.get)return[];try{const raw=await store.get(ERROR_KEY),parsed=raw?JSON.parse(raw):[];return Array.isArray(parsed)?parsed:[];}catch{return[];}}
export async function handleXPublicFailureStatus(request,env={}){if(request.method!=='GET')return new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:JSON_HEADERS});const errors=await readErrors(env),last=errors.length?safeError(errors[errors.length-1]):null;return new Response(JSON.stringify({ok:true,version:'betpro-x-public-failure-status-v1',failureCount:errors.length,lastFailure:last,safety:{readOnly:true,secretsExposed:false,contentExposed:false,publishes:false,externalEffectsExecuted:false}}),{headers:JSON_HEADERS});}
export default{handleXPublicFailureStatus};
