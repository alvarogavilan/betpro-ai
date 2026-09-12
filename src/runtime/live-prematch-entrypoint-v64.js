import runtime from './live-prematch-entrypoint-v63.js';
import { runDirectLivePublication } from '../operations/live-direct-publication-policy.js';
import { publishRapidLiveCandidatesDirect } from '../operations/rapid-live-direct-adapter.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const STATUS_KEY='operations:live-direct-publication:last:v1';
const RAPID_STATUS_KEY='operations:rapid-sports-derived-markets:status:v1';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
function publicDelivery(record={}){
  const telegram=[...(Array.isArray(record?.delivery?.publicFanout)?record.delivery.publicFanout:[]),...(Array.isArray(record?.publicationDelivery?.telegram)?record.publicationDelivery.telegram:[])];
  return{telegram:[...new Set(telegram.filter(x=>x?.ok===true&&!x?.skipped).map(x=>text(x.channel)).filter(Boolean))],x:Boolean(record?.publicationDelivery?.x?.postId||record?.x?.postId||record?.xPostId)};
}
function sanitizedRecord(record={}){
  const p=record.publication||{},delivery=publicDelivery(record),outcome=text(record.outcome||record?.settlement?.outcome).toUpperCase()||null;
  return{recordId:record.recordId||null,fixtureId:record.fixtureId||null,createdAt:record.createdAt||null,observedAt:record.observedAt||null,state:record.state||null,live:p.live===true||text(p.status).toLowerCase().includes('live'),competition:p.competition||null,homeTeam:p.homeTeam||null,awayTeam:p.awayTeam||null,market:p.market||record.market||null,selection:p.selection||record.selection||null,line:p.line??null,odds:num(record.odds??p.odds),modelProbability:num(p.modelProbability),outcome,score:record?.settlement?.score||record?.resolved?.score||record?.score||null,settledAt:record?.settledAt||record?.settlement?.settledAt||null,delivery};
}
async function pickHistory(env,limit=100){
  const kv=store(env);if(!kv?.list||!kv?.get)return{ok:false,reason:'STORE_UNAVAILABLE',records:[]};
  const listed=await kv.list({prefix:'betpro:shadow:picks:',limit:1000}),rows=[];
  for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;try{const raw=await kv.get(item.name);if(!raw)continue;const record=JSON.parse(raw);rows.push(sanitizedRecord(record));}catch{}}
  rows.sort((a,b)=>Date.parse(b.createdAt||b.observedAt||0)-Date.parse(a.createdAt||a.observedAt||0));
  const published=rows.filter(r=>r.delivery.telegram.length||r.delivery.x),settled=published.filter(r=>r.outcome);
  const counts={totalShadow:rows.length,published:published.length,settled:settled.length,won:settled.filter(r=>r.outcome==='WON').length,lost:settled.filter(r=>r.outcome==='LOST').length,push:settled.filter(r=>r.outcome==='PUSH').length,void:settled.filter(r=>r.outcome==='VOID').length,pendingSettlement:published.filter(r=>!r.outcome).length};
  return{ok:true,generatedAt:new Date().toISOString(),counts,records:rows.slice(0,Math.max(1,Math.min(200,Number(limit)||100))),safety:{readOnly:true,noSecrets:true,noBetting:true}};
}
async function waitForFreshRapidStatus(env,scheduledTime,maxWaitMs=12000){
  const kv=store(env);if(!kv?.get)return{fresh:false,reason:'STORE_UNAVAILABLE',waitedMs:0};
  const target=Math.floor(Number(scheduledTime||Date.now())/60000)*60000,started=Date.now();
  while(Date.now()-started<maxWaitMs){
    try{
      const raw=await kv.get(RAPID_STATUS_KEY);if(raw){const parsed=JSON.parse(raw),stamp=Number(parsed?.generatedAtMs)||Date.parse(parsed?.generatedAt||'');if(Number.isFinite(stamp)&&stamp>=target)return{fresh:true,generatedAt:parsed.generatedAt||new Date(stamp).toISOString(),waitedMs:Date.now()-started};}
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  return{fresh:false,reason:'SAME_TICK_RAPID_STATUS_TIMEOUT',waitedMs:Date.now()-started};
}
async function runAndPersist(env,nowMs){
  const rapidBarrier=await waitForFreshRapidStatus(env,nowMs);
  const [shadow,rapid]=await Promise.allSettled([
    runDirectLivePublication(env,{nowMs:Date.now()}),
    publishRapidLiveCandidatesDirect(env,{nowMs:Date.now()})
  ]);
  const result={ok:shadow.status==='fulfilled'&&rapid.status==='fulfilled'&&shadow.value?.ok!==false&&rapid.value?.ok!==false,rapidBarrier,shadow:shadow.status==='fulfilled'?shadow.value:{ok:false,error:String(shadow.reason)},rapid:rapid.status==='fulfilled'?rapid.value:{ok:false,error:String(rapid.reason)},policy:'CEO_DIRECT_LIVE_PUBLICATION_2026_09_10'};
  try{await store(env)?.put?.(STATUS_KEY,JSON.stringify({...result,at:new Date().toISOString()}),{expirationTtl:60*60*24*30});}catch{}
  return result;
}
async function readStatus(env){try{const raw=await store(env)?.get?.(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
export default{
  async fetch(request,env,ctx){
    const url=new URL(request.url),path=url.pathname;
    if(path==='/health/live-direct-publication'){const status=await readStatus(env);return json(status||{ok:false,reason:'NO_DIRECT_LIVE_RUN_YET'},status?200:404);}
    if(path==='/health/pick-history'){return json(await pickHistory(env,url.searchParams.get('limit')||100));}
    return runtime.fetch(request,env,ctx);
  },
  async scheduled(controller,env,ctx){
    const base=runtime.scheduled(controller,env,ctx);
    ctx?.waitUntil?.(runAndPersist(env,controller?.scheduledTime||Date.now()).catch(()=>null));
    return base;
  }
};
export{STATUS_KEY,RAPID_STATUS_KEY,pickHistory,sanitizedRecord,publicDelivery,waitForFreshRapidStatus,runAndPersist};
