const BASE_URL='https://api.odds-api.io/v3';
const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const compact=v=>lower(v).replace(/[^a-z0-9]+/g,'');
const ROTATION_PREFIX='operations:rapid-sports-provider-catalog:v1:sportkey-cursor:';
const ROTATION_TTL_SECONDS=365*24*60*60;
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function classifyRapidSport(row={}){const hay=compact(`${row.name||''} ${row.slug||row.key||row.id||''}`);if(hay.includes('esport'))return'ESPORTS';if(hay.includes('tabletennis')||hay.includes('pingpong'))return'TABLE_TENNIS';return null;}
async function fetchRapidSportsCatalog(options={}){const fetchImpl=options.fetchImpl||fetch;const r=await fetchImpl(`${BASE_URL}/sports`,{headers:{accept:'application/json'}});let body=null;try{body=await r.json();}catch{}if(!r?.ok)return{ok:false,httpStatus:Number(r?.status)||null,reason:`odds_api_io_http_${r?.status||'unknown'}`,sports:[]};const rows=Array.isArray(body)?body:Array.isArray(body?.sports)?body.sports:[],sports=[];for(const row of rows){const family=classifyRapidSport(row);if(!family)continue;sports.push({family,name:text(row.name||row.title||row.label),sportKey:text(row.slug||row.key||row.id||row.sport),raw:row});}return{ok:true,httpStatus:Number(r.status)||200,sports};}
// 2026-09-12 (explicit CEO request: "cubre la totalidad de variantes... a full"): every consumer
// of fetchRapidSportsCatalog() used to collapse its flat `sports` array into a Map keyed by
// `family` (`new Map(catalog.sports.map(s=>[s.family,s]))`), which silently keeps only the LAST
// real sport key odds-api.io lists under ESPORTS/TABLE_TENNIS -- if the provider lists several
// distinct esports titles (or table-tennis sub-leagues) as separate sport keys under the same
// family, every one except the last was never queried at all, not merely filtered downstream.
// sportsForFamily() exposes every real candidate; rotatedSportKeyForFamily() then round-robins
// through them one-per-call via a KV-persisted cursor, so a caller that budgets exactly one
// odds-api.io request per family per cycle (the existing, deliberate rate-limit-safe pattern)
// keeps that same real request budget while eventually covering every real sport key over
// successive cycles, instead of amplifying request volume by querying all of them at once.
function sportsForFamily(catalog={},family){return (Array.isArray(catalog.sports)?catalog.sports:[]).filter(s=>s.family===family&&text(s.sportKey));}
async function rotatedSportKeyForFamily(env,catalog,family){
  const candidates=sportsForFamily(catalog,family);
  if(!candidates.length)return null;
  if(candidates.length===1)return candidates[0];
  const kv=store(env),key=`${ROTATION_PREFIX}${family.toLowerCase()}`;
  let cursor=0;try{const n=Number(await kv?.get?.(key));cursor=Number.isFinite(n)&&n>=0?Math.floor(n):0;}catch{}
  const slot=cursor%candidates.length;
  try{await kv?.put?.(key,String((slot+1)%candidates.length),{expirationTtl:ROTATION_TTL_SECONDS});}catch{}
  return candidates[slot];
}
export{BASE_URL,classifyRapidSport,fetchRapidSportsCatalog,sportsForFamily,rotatedSportKeyForFamily};
export default{fetchRapidSportsCatalog,sportsForFamily,rotatedSportKeyForFamily};
