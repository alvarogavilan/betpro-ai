import {fetchRapidSportsCatalog,rotatedSportKeyForFamily} from './rapid-sports-provider-catalog.js';
import {PREFIX,requestJson,persistFamily,historyWindow} from './rapid-sports-settled-backfill.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const BASE_URL='https://api.odds-api.io/v3';
const TTL_SECONDS=365*24*60*60;
const FIRST_KEY=`${PREFIX}fair-next-first-family`;
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
const cursorKey=family=>`${PREFIX}${family.toLowerCase()}:history-window-cursor`;
const skipKey=family=>`${PREFIX}${family.toLowerCase()}:history-window-skip`;
const anchorKey=family=>`${PREFIX}${family.toLowerCase()}:history-window-anchor`;
const participantCursorKey=family=>`${PREFIX}${family.toLowerCase()}:participant-cursor`;
const modeKey=family=>`${PREFIX}${family.toLowerCase()}:fair-history-mode`;
function apiUrl(path,params={}){const u=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,v);return u.toString();}
async function cursor(kv,family){try{const n=Number(await kv?.get?.(cursorKey(family)));return Number.isFinite(n)&&n>=0?Math.floor(n):0;}catch{return 0;}}
async function setCursor(kv,family,n){try{await kv?.put?.(cursorKey(family),String(n),{expirationTtl:TTL_SECONDS});}catch{}}
async function pageSkip(kv,family){try{const n=Number(await kv?.get?.(skipKey(family)));return Number.isFinite(n)&&n>=0?Math.floor(n):0;}catch{return 0;}}
async function setPageSkip(kv,family,n){try{await kv?.put?.(skipKey(family),String(n),{expirationTtl:TTL_SECONDS});}catch{}}
async function pageAnchor(kv,family){try{const raw=await kv?.get?.(anchorKey(family));if(!raw)return null;const row=JSON.parse(raw);return row&&Number.isFinite(Number(row.slot))&&text(row.from)&&text(row.to)?{slot:Number(row.slot),windowCount:Number(row.windowCount)||1,from:text(row.from),to:text(row.to)}:null;}catch{return null;}}
async function setPageAnchor(kv,family,window){try{await kv?.put?.(anchorKey(family),window?JSON.stringify({slot:window.slot,windowCount:window.windowCount,from:window.from,to:window.to}):'',{expirationTtl:TTL_SECONDS});}catch{}}
async function participantCursor(kv,family){try{const n=Number(await kv?.get?.(participantCursorKey(family)));return Number.isFinite(n)&&n>=0?Math.floor(n):0;}catch{return 0;}}
async function setParticipantCursor(kv,family,n){try{await kv?.put?.(participantCursorKey(family),String(n),{expirationTtl:TTL_SECONDS});}catch{}}
async function nextOrder(kv){let first='ESPORTS';try{const raw=text(await kv?.get?.(FIRST_KEY)).toUpperCase();if(raw==='TABLE_TENNIS'||raw==='ESPORTS')first=raw;}catch{}const second=first==='ESPORTS'?'TABLE_TENNIS':'ESPORTS';try{await kv?.put?.(FIRST_KEY,second,{expirationTtl:TTL_SECONDS});}catch{}return[first,second];}
async function nextHistoryMode(kv,family){let current='PARTICIPANT';try{const raw=text(await kv?.get?.(modeKey(family))).toUpperCase();if(raw==='PARTICIPANT'||raw==='FAMILY_WINDOW')current=raw;}catch{}const next=current==='PARTICIPANT'?'FAMILY_WINDOW':'PARTICIPANT';try{await kv?.put?.(modeKey(family),next,{expirationTtl:TTL_SECONDS});}catch{}return current;}
function mirrorSport(family){return family==='TABLE_TENNIS'?'table-tennis':'esports';}
// 2026-09-15 (real CEO report: "no ha llegado el resultado de este de tenis de mesa"). This used
// to also drop a participant once their match's own startsAt was more than 2h in the past, even
// when the mirror still captured them (i.e. still fresh by the 24h check below) -- so a real match
// that took the settled-events provider longer than 2h to confirm as finished permanently fell out
// of the actively-pursued participant list the moment that clock passed, leaving its result to the
// much slower FAMILY_WINDOW rotation (up to dozens of cycles to revisit the right week). The 24h
// capturedAt freshness check already bounds how large/stale this list can get; a separate,
// tighter time-since-kickoff cutoff only ever shrinks real coverage without adding any real safety.
async function currentParticipantIds(env,family,nowMs=Date.now()){
  const index=await readBet365MultisportMirrorIndex(env,mirrorSport(family)).catch(()=>null),rows=Array.isArray(index?.events)?index.events:[],ids=[];
  for(const row of rows){
    const captured=Date.parse(row?.capturedAt||'');
    if(Number.isFinite(captured)&&nowMs-captured>24*60*60*1000)continue;
    for(const id of [row?.homeId,row?.awayId])if(text(id)&&!ids.includes(text(id)))ids.push(text(id));
  }
  return ids;
}
async function nextTargetParticipant(env,kv,family,nowMs){const ids=await currentParticipantIds(env,family,nowMs);if(!ids.length)return null;const cur=await participantCursor(kv,family),slot=cur%ids.length,id=ids[slot];await setParticipantCursor(kv,family,(slot+1)%ids.length);return{id,slot,count:ids.length};}
async function familyWindowFetch({env,kv,family,sport,apiKey,nowMs,lookbackDays,windowDays,limit,fetchImpl,options}){
  const cur=await cursor(kv,family),skip=await pageSkip(kv,family),anchor=skip>0?await pageAnchor(kv,family):null;
  const computedWindow=historyWindow(nowMs,lookbackDays,windowDays,cur),window=skip>0&&anchor&&anchor.slot===computedWindow.slot?anchor:computedWindow;
  const response=await requestJson(apiUrl('/events',{apiKey,sport:sport.sportKey,status:'settled',from:window.from,to:window.to,limit,skip}),{fetchImpl,retries:options.retries??0,baseDelayMs:options.baseDelayMs??3000});
  if(!response.ok)return{family,ok:false,sportKey:sport.sportKey,httpStatus:response.httpStatus,reason:response.reason,mode:'FAMILY_WINDOW',historyWindow:window,skip,anchored:Boolean(anchor),stopAll:response.httpStatus===429};
  const events=Array.isArray(response.body)?response.body:Array.isArray(response.body?.events)?response.body.events:[],pageFull=events.length>=limit,nextSkip=pageFull?skip+events.length:0,nextWindowSlot=pageFull?window.slot:(window.slot+1)%window.windowCount;
  await setPageSkip(kv,family,nextSkip);await setCursor(kv,family,nextWindowSlot);await setPageAnchor(kv,family,pageFull?window:null);
  if(!events.length)return{family,ok:false,sportKey:sport.sportKey,reason:skip>0?'PAGINATION_EXHAUSTED_WINDOW':'NO_SETTLED_EVENTS_RETURNED',mode:'FAMILY_WINDOW',windows:[{...window,events:0,skip,pageFull:false,anchored:skip>0&&Boolean(anchor)}],nextWindowSlot,nextSkip:0,paginationContinues:false};
  const dedup=[...new Map(events.map(e=>[text(e.id||e.eventId),e])).values()],persisted=await persistFamily(env,family,sport.sportKey,dedup,nowMs);
  return{ok:true,...persisted,mode:'FAMILY_WINDOW',windows:[{...window,events:events.length,skip,pageFull,anchored:skip>0&&Boolean(anchor)}],nextWindowSlot,nextSkip,paginationContinues:pageFull};
}

export async function backfillRapidSportsSettledFair(env={},options={}){
  const apiKey=keyFrom(env);if(!apiKey)return{ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',families:[]};
  const nowMs=Number(options.nowMs??Date.now()),limit=Math.max(1,Math.min(100,Math.floor(Number(options.limit)||100))),lookbackDays=Math.max(1,Math.min(180,Math.floor(Number(options.lookbackDays)||60))),windowDays=Math.max(1,Math.min(10,Math.floor(Number(options.windowDays)||1))),fetchImpl=options.fetchImpl||fetch,kv=store(env);
  const catalog=await fetchRapidSportsCatalog({fetchImpl});if(!catalog.ok)return{ok:false,reason:catalog.reason,httpStatus:catalog.httpStatus,families:[]};
  const order=await nextOrder(kv),families=[];
  for(const family of order){
    const sport=await rotatedSportKeyForFamily(env,catalog,family);if(!sport?.sportKey){families.push({family,ok:false,reason:'PROVIDER_SPORT_KEY_NOT_FOUND'});continue;}
    const mode=await nextHistoryMode(kv,family);
    if(mode==='PARTICIPANT'){
      const target=await nextTargetParticipant(env,kv,family,nowMs);
      if(target){
        const from=new Date(nowMs-lookbackDays*24*60*60*1000).toISOString(),to=new Date(nowMs).toISOString();
        const response=await requestJson(apiUrl('/events',{apiKey,sport:sport.sportKey,participantId:target.id,status:'settled',from,to,limit}),{fetchImpl,retries:options.retries??0,baseDelayMs:options.baseDelayMs??3000});
        if(!response.ok){families.push({family,ok:false,sportKey:sport.sportKey,httpStatus:response.httpStatus,reason:response.reason,mode:'PARTICIPANT_TARGETED',participantId:target.id,participantSlot:target.slot,participantCount:target.count});if(response.httpStatus===429)break;continue;}
        const events=Array.isArray(response.body)?response.body:Array.isArray(response.body?.events)?response.body.events:[];
        if(events.length){const dedup=[...new Map(events.map(e=>[text(e.id||e.eventId),e])).values()],persisted=await persistFamily(env,family,sport.sportKey,dedup,nowMs);families.push({ok:true,...persisted,mode:'PARTICIPANT_TARGETED',participantId:target.id,participantSlot:target.slot,participantCount:target.count,lookbackDays});}
        else families.push({family,ok:false,sportKey:sport.sportKey,reason:'NO_SETTLED_EVENTS_FOR_CURRENT_PARTICIPANT',mode:'PARTICIPANT_TARGETED',participantId:target.id,participantSlot:target.slot,participantCount:target.count});
        continue;
      }
    }
    const familyResult=await familyWindowFetch({env,kv,family,sport,apiKey,nowMs,lookbackDays,windowDays,limit,fetchImpl,options});
    families.push(familyResult);if(familyResult.stopAll)break;
  }
  return{ok:families.some(x=>x.ok),at:new Date(nowMs).toISOString(),lookbackDays,windowDays,order,families,rateLimitPolicy:{requestsPerFamilyPerCycle:1,retries:options.retries??0,alternateFirstFamilyEachCycle:true,stopAfter429:true,alternateParticipantAndFamilyWindow:true,targetCurrentParticipantsWhenIdsAvailable:true,familyWindowFeedsParticipantIndependentTotals:true,noExtraProviderCalls:true},settledUsage:'OUTCOME_HISTORY_ONLY_CURRENT_QUOTES_STILL_REQUIRE_BET365',pickGenerationEnabled:false};
}
export{skipKey,anchorKey,participantCursorKey,modeKey,pageSkip,setPageSkip,pageAnchor,setPageAnchor,currentParticipantIds,nextTargetParticipant,nextHistoryMode,familyWindowFetch};
export default{backfillRapidSportsSettledFair};
