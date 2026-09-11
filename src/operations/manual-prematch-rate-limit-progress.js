const STATE_KEY='operations:manual-prematch-market-audit:v46';
const text=v=>String(v??'').trim();
const eventKey=e=>text(e?.id||e?.eventId)||[text(e?.homeTeam),text(e?.awayTeam),text(e?.startsAt)].join('|');
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;

export async function repairCloneCoveredRateLimitStall(env={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,reason:'STORE_REQUIRED'};
  let state=null;try{const raw=await kv.get(STATE_KEY);state=raw?JSON.parse(raw):null;}catch{}
  if(!state||state.status!=='rate_limited')return{ok:true,skipped:'NOT_RATE_LIMITED'};
  const batches=Array.isArray(state.batches)?state.batches:[],last=batches[batches.length-1]||{};
  const requested=Math.max(0,Number(last.requested)||0),cloneResolved=Math.max(0,Number(last.cloneResolved)||0),advanced=Math.max(0,Number(last.advanced)||0);
  if(!requested||advanced>0||cloneResolved<=0)return{ok:true,skipped:'NO_CLONE_PROGRESS_TO_PRESERVE'};
  const cursor=Math.max(0,Number(state.cursor)||0),catalog=Array.isArray(state.catalog)?state.catalog:[],batch=catalog.slice(cursor,cursor+requested);
  if(!batch.length)return{ok:true,skipped:'EMPTY_BATCH'};
  const accepted=new Set((Array.isArray(state.acceptedEvents)?state.acceptedEvents:[]).map(eventKey).filter(Boolean));
  const resolved=batch.filter(e=>accepted.has(eventKey(e))),unresolved=batch.filter(e=>!accepted.has(eventKey(e)));
  if(!resolved.length)return{ok:true,skipped:'NO_RESOLVED_IDENTITIES'};
  const before=catalog.slice(0,cursor),after=catalog.slice(cursor+batch.length);
  state.catalog=[...before,...after,...unresolved];
  state.total=state.catalog.length;
  state.rateLimited=false;state.retryAt=null;state.status=cursor>=state.catalog.length?'finalizing':'pending';state.updatedAt=new Date(nowMs).toISOString();
  state.batches=[...batches,{at:state.updatedAt,stage:'clone_progress_preserved_after_rate_limit',requested:batch.length,resolvedRemoved:resolved.length,unresolvedDeferredToTail:unresolved.length,cursor,providerRequests:0,rateLimited:false}].slice(-50);
  await kv.put(STATE_KEY,JSON.stringify(state),{expirationTtl:60*60*48});
  return{ok:true,repaired:true,resolvedRemoved:resolved.length,unresolvedDeferred:unresolved.length,nextStatus:state.status,cursor};
}

export{STATE_KEY};
export default{repairCloneCoveredRateLimitStall};
