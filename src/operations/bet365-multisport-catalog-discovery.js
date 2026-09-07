const BASE_URL='https://api.odds-api.io/v3';
const STATUS_KEY='operations:bet365-multisport-catalog:status:v1';
const CATALOG_KEY='operations:bet365-multisport-catalog:items:v1';
const TTL_SECONDS=7*24*60*60;
const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}
function normalizeSport(row={}){const key=text(row.key||row.slug||row.id||row.sport).toLowerCase();const name=text(row.name||row.title||row.label||key);return key?{sportKey:key,name,providerDiscovered:true,bet365Coverage:'UNPROVEN',observedBet365At:null}:null;}
async function discoverBet365MultisportCatalog(env={},options={}){
  const kv=store(env);if(!kv?.put)throw new Error('bet365_multisport_catalog_store_unavailable');
  const fetchImpl=options.fetchImpl||fetch;const nowMs=Number(options.nowMs??Date.now());const at=new Date(nowMs).toISOString();
  const apiKey=text(env?.BETPRO_ODDS_API_IO_KEY);const url=new URL(`${BASE_URL}/sports`);if(apiKey)url.searchParams.set('apiKey',apiKey);
  let response,body=null;
  try{response=await fetchImpl(url.toString(),{headers:{accept:'application/json'}});try{body=await response.json();}catch{}if(!response?.ok)throw Object.assign(new Error(`odds_api_io_http_${response?.status||'unknown'}`),{status:Number(response?.status)||null});}
  catch(error){const status={schemaVersion:1,at,ok:false,reason:text(error?.message||error),httpStatus:Number(error?.status)||null,sportsDiscovered:0};await putJson(kv,STATUS_KEY,status);return status;}
  const rows=(Array.isArray(body)?body:Array.isArray(body?.sports)?body.sports:[]).map(normalizeSport).filter(Boolean);
  const previous=await readJson(kv,CATALOG_KEY);const old=new Map((Array.isArray(previous?.sports)?previous.sports:[]).map(row=>[text(row.sportKey),row]));
  const sports=rows.map(row=>{const prior=old.get(row.sportKey)||{};return {...row,bet365Coverage:prior.bet365Coverage||'UNPROVEN',observedBet365At:prior.observedBet365At||null};});
  const catalog={schemaVersion:1,updatedAt:at,source:'odds-api.io',bookmaker:'Bet365',coverageSemantics:'PROVIDER_DISCOVERY_DOES_NOT_PROVE_BET365',sports};
  const status={schemaVersion:1,at,ok:true,sportsDiscovered:sports.length,bet365Observed:sports.filter(row=>row.bet365Coverage==='OBSERVED').length};
  await putJson(kv,CATALOG_KEY,catalog);await putJson(kv,STATUS_KEY,status);return status;
}
async function readBet365MultisportCatalog(env={}){return readJson(store(env),CATALOG_KEY);}
async function readBet365MultisportCatalogStatus(env={}){return readJson(store(env),STATUS_KEY);}
export {BASE_URL,STATUS_KEY,CATALOG_KEY,TTL_SECONDS,normalizeSport,discoverBet365MultisportCatalog,readBet365MultisportCatalog,readBet365MultisportCatalogStatus};
export default {discoverBet365MultisportCatalog,readBet365MultisportCatalog,readBet365MultisportCatalogStatus};
