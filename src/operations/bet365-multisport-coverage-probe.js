const BASE_URL='https://api.odds-api.io/v3';
const CATALOG_KEY='operations:bet365-multisport-catalog:items:v1';
const text=v=>String(v??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function limitOf(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(5,n)):3;}
async function readJson(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function probeBet365MultisportCoverage(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)throw new Error('BET365_MULTISPORT_CATALOG_STORE_REQUIRED');
  const apiKey=text(env?.BETPRO_ODDS_API_IO_KEY);if(!apiKey)return{ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',requests:0,probes:[]};
  const catalog=await readJson(kv,CATALOG_KEY);const sports=Array.isArray(catalog?.sports)?catalog.sports:[];if(!sports.length)return{ok:false,reason:'BET365_MULTISPORT_CATALOG_EMPTY',requests:0,probes:[]};
  const maxSports=limitOf(options.maxSports);const candidates=sports.filter(row=>row?.bet365Coverage!=='OBSERVED').slice(0,maxSports);const fetchImpl=options.fetchImpl||fetch;const nowMs=Number(options.nowMs??Date.now());const observedAt=new Date(nowMs).toISOString();const probes=[];
  for(const row of candidates){const sport=text(row.sportKey);const url=new URL(`${BASE_URL}/events`);url.searchParams.set('apiKey',apiKey);url.searchParams.set('sport',sport);url.searchParams.set('status','pending');url.searchParams.set('bookmaker','Bet365');url.searchParams.set('limit','1');let observed=false,httpStatus=null,reason=null;
    try{const response=await fetchImpl(url.toString(),{headers:{accept:'application/json'}});httpStatus=Number(response?.status)||null;let body=null;try{body=await response.json();}catch{}if(!response?.ok)reason=`odds_api_io_http_${response?.status||'unknown'}`;else observed=Array.isArray(body)&&body.length>0;}
    catch(error){reason=text(error?.message||error)||'odds_api_io_request_failed';}
    probes.push({sportKey:sport,observed,httpStatus,reason});if(observed){row.bet365Coverage='OBSERVED';row.observedBet365At=observedAt;}
  }
  await kv.put(CATALOG_KEY,JSON.stringify({...catalog,updatedAt:observedAt,sports}));
  return{ok:true,requests:probes.length,probes,observedNow:probes.filter(row=>row.observed).length,remainingUnproven:sports.filter(row=>row.bet365Coverage!=='OBSERVED').length};
}
module.exports={BASE_URL,CATALOG_KEY,limitOf,probeBet365MultisportCoverage};
