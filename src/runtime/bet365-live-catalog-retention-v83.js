const CATALOG_CACHE_KEY='provider:odds-api-io:bet365-catalog:v1';
const DEFAULT_RETENTION_MS=3*60*60*1000;

function clean(value){return String(value??'').trim();}
function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
function kickoffMs(event={}){return Date.parse(event.startsAt||event.date||'');}
function identity(event={}){return clean(event.id)||[clean(event.homeTeam||event.home),clean(event.awayTeam||event.away),clean(event.startsAt||event.date)].join('|');}
function recentStarted(event={},nowMs=Date.now(),retentionMs=DEFAULT_RETENTION_MS){
  const start=kickoffMs(event);
  return Number.isFinite(start)&&start<=nowMs&&start>=nowMs-retentionMs;
}
function mergeCatalogPayload(previousRaw,nextRaw,nowMs=Date.now(),retentionMs=DEFAULT_RETENTION_MS){
  const previous=safeJson(previousRaw)||{};
  const next=safeJson(nextRaw);
  if(!next||!Array.isArray(next.events))return nextRaw;
  const current=Array.isArray(next.events)?next.events:[];
  const known=new Set(current.map(identity).filter(Boolean));
  const retained=(Array.isArray(previous.events)?previous.events:[])
    .filter(event=>recentStarted(event,nowMs,retentionMs))
    .filter(event=>{const key=identity(event);if(!key||known.has(key))return false;known.add(key);return true;});
  return JSON.stringify({...next,events:[...current,...retained],retainedRecentlyStarted:retained.length});
}
function wrapCatalogStore(store,nowMs=Date.now(),retentionMs=DEFAULT_RETENTION_MS){
  if(!store?.put||!store?.get)return store;
  return new Proxy(store,{
    get(target,property){
      if(property==='put'){
        return async(key,value,options)=>{
          let next=value;
          if(key===CATALOG_CACHE_KEY){
            let previous=null;
            try{previous=await target.get(key);}catch{}
            next=mergeCatalogPayload(previous,value,nowMs,retentionMs);
          }
          return target.put(key,next,options);
        };
      }
      const value=Reflect.get(target,property,target);
      return typeof value==='function'?value.bind(target):value;
    }
  });
}
function prematchCatalogRetentionEnv(env={},nowMs=Date.now()){
  const store=env.LIVE_KV;
  return store?{...env,LIVE_KV:wrapCatalogStore(store,nowMs)}:env;
}

export{CATALOG_CACHE_KEY,DEFAULT_RETENTION_MS,recentStarted,mergeCatalogPayload,wrapCatalogStore,prematchCatalogRetentionEnv};
