'use strict';

const DAY_MS=24*60*60*1000;
const DEFAULT_DAILY_BUDGET=500;
const DEFAULT_HOURLY_BUDGET=100;
const STATE_KEY='operations:bet365-zero-cost-mirror:latest:v1';

function clean(v){return String(v??'').trim();}
function num(v,fallback){const n=Number(v);return Number.isFinite(n)?n:fallback;}
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function nowIso(nowMs=Date.now()){return new Date(nowMs).toISOString();}
function eventId(e={}){return clean(e.id??e.eventId??e.fixtureId);}
function startMs(e={}){const raw=e.startsAt??e.date??e.startTime??e.kickoff;const n=Date.parse(raw||'');return Number.isFinite(n)?n:null;}
function isLive(e={}){const s=clean(e.status).toLowerCase();return s==='live'||s==='inplay'||s==='in_play'||s==='playing'||Number(e.minute)>0;}
function isFinished(e={}){const s=clean(e.status).toLowerCase();return ['finished','final','ft','ended','cancelled','postponed'].includes(s);}
function marketCount(snapshot={}){if(Array.isArray(snapshot.markets))return snapshot.markets.length;if(Array.isArray(snapshot.quotes))return snapshot.quotes.length;return Number(snapshot.marketCount||0);}
function fingerprint(snapshot={}){
  const rows=(Array.isArray(snapshot.quotes)?snapshot.quotes:Array.isArray(snapshot.markets)?snapshot.markets:[]).map(x=>[
    clean(x.family??x.market??x.name),clean(x.period),clean(x.team),clean(x.player),x.line??'',clean(x.selection),Number(x.decimalOdd??x.odds??x.price)||''
  ].join('|')).sort();
  return [clean(snapshot.status),snapshot.minute??'',rows.join('~')].join('::');
}
function refreshTier(event={},options={},nowMs=Date.now()){
  if(isFinished(event))return{tier:'closed',ttlMs:Infinity,priority:0};
  if(isLive(event)){
    const hot=Boolean(options.hotCandidate||event.hotCandidate||event.candidate);
    return hot?{tier:'live_hot',ttlMs:15_000,priority:100}:{tier:'live',ttlMs:60_000,priority:90};
  }
  const starts=startMs(event);
  const delta=starts===null?Infinity:starts-nowMs;
  if(delta<=60*60*1000)return{tier:'prematch_1h',ttlMs:5*60*1000,priority:70};
  if(delta<=6*60*60*1000)return{tier:'prematch_6h',ttlMs:15*60*1000,priority:50};
  if(delta<=24*60*60*1000)return{tier:'prematch_24h',ttlMs:60*60*1000,priority:30};
  return{tier:'catalog_cold',ttlMs:6*60*60*1000,priority:10};
}
function cacheFresh(snapshot={},tier={},nowMs=Date.now()){
  const ts=Date.parse(snapshot.fetchedAt??snapshot.updatedAt??'');
  if(!Number.isFinite(ts))return false;
  return nowMs-ts<Number(tier.ttlMs||0);
}
function dateKey(nowMs=Date.now()){return new Date(nowMs).toISOString().slice(0,10);}
function hourKey(nowMs=Date.now()){return new Date(nowMs).toISOString().slice(0,13);}
function emptyState(nowMs=Date.now()){return{version:1,date:dateKey(nowMs),hour:hourKey(nowMs),dailyUsed:0,hourlyUsed:0,lastUpdatedAt:nowIso(nowMs),events:{}};}
function rollState(state={},nowMs=Date.now()){
  const next={...emptyState(nowMs),...state,events:{...(state.events||{})}};
  if(next.date!==dateKey(nowMs)){next.date=dateKey(nowMs);next.dailyUsed=0;next.hour=hourKey(nowMs);next.hourlyUsed=0;}
  else if(next.hour!==hourKey(nowMs)){next.hour=hourKey(nowMs);next.hourlyUsed=0;}
  next.lastUpdatedAt=nowIso(nowMs);
  return next;
}
function budgets(env={}){return{daily:clamp(num(env.BETPRO_ODDS_API_IO_FREE_DAILY_BUDGET,DEFAULT_DAILY_BUDGET),1,500),hourly:clamp(num(env.BETPRO_ODDS_API_IO_FREE_HOURLY_BUDGET,DEFAULT_HOURLY_BUDGET),1,100)};}
function canSpend(state={},env={}){const b=budgets(env);return state.dailyUsed<b.daily&&state.hourlyUsed<b.hourly;}
function shouldRefresh(event={},cachedSnapshot=null,state={},env={},options={},nowMs=Date.now()){
  const tier=refreshTier(event,options,nowMs);
  if(tier.tier==='closed')return{refresh:false,reason:'event_closed',tier};
  if(cachedSnapshot&&cacheFresh(cachedSnapshot,tier,nowMs))return{refresh:false,reason:'cache_fresh',tier};
  if(!canSpend(state,env))return{refresh:false,reason:'free_quota_guard',tier};
  return{refresh:true,reason:'refresh_due',tier};
}
function rankEvents(events=[],cacheById={},state={},env={},options={},nowMs=Date.now()){
  return (Array.isArray(events)?events:[]).map(event=>{
    const id=eventId(event),cached=cacheById?.[id]||null,decision=shouldRefresh(event,cached,state,env,{...options,hotCandidate:Boolean(options?.hotCandidateIds?.includes?.(id))},nowMs);
    const age=cached?Math.max(0,nowMs-Date.parse(cached.fetchedAt??cached.updatedAt??nowIso(nowMs))):Infinity;
    return{event,id,decision,score:decision.tier.priority+(Number.isFinite(age)?Math.min(20,age/60000):20)};
  }).filter(x=>x.id&&x.decision.refresh).sort((a,b)=>b.score-a.score);
}
function consume(state={},count=1,nowMs=Date.now()){const s=rollState(state,nowMs);const n=Math.max(0,Math.floor(Number(count)||0));s.dailyUsed+=n;s.hourlyUsed+=n;s.lastUpdatedAt=nowIso(nowMs);return s;}
function recordSnapshot(state={},event={},snapshot={},nowMs=Date.now()){
  const s=rollState(state,nowMs),id=eventId(event);if(!id)return s;
  const previous=s.events[id]||null;const nextFingerprint=fingerprint(snapshot);
  s.events[id]={fetchedAt:snapshot.fetchedAt??nowIso(nowMs),fingerprint:nextFingerprint,changed:!previous||previous.fingerprint!==nextFingerprint,marketCount:marketCount(snapshot),sport:clean(event.sport),status:clean(event.status),startsAt:event.startsAt??event.date??null};
  return s;
}
async function readState(store,nowMs=Date.now()){
  if(!store?.get)return emptyState(nowMs);
  try{const raw=await store.get(STATE_KEY);return rollState(raw?JSON.parse(raw):{},nowMs);}catch{return emptyState(nowMs);}
}
async function writeState(store,state){if(store?.put)await store.put(STATE_KEY,JSON.stringify(state));}
function projectedCapacity(env={}){const b=budgets(env);return{dailyRequests:b.daily,hourlyRequests:b.hourly,maxLiveEventsAt60sIf24h:b.daily/1440,maxLiveEventsAt15sIf24h:b.daily/5760,note:'full-market continuous mirroring of every Bet365 event is mathematically impossible inside a 500/day free quota; selective persistent mirroring is required'};}

module.exports={STATE_KEY,DAY_MS,DEFAULT_DAILY_BUDGET,DEFAULT_HOURLY_BUDGET,eventId,startMs,isLive,isFinished,marketCount,fingerprint,refreshTier,cacheFresh,dateKey,hourKey,emptyState,rollState,budgets,canSpend,shouldRefresh,rankEvents,consume,recordSnapshot,readState,writeState,projectedCapacity};
